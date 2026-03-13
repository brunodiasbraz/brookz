import fs from 'node:fs';
import path from 'node:path';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AUDIOBOOKS_ROOT } from '../config';
import { DatabaseService } from '../database/database.service';

type ProgressRow = {
  book_id: string;
  track_id: string;
  completed: number;
  last_position: number;
  duration: number;
};

type RatingRow = {
  book_id: string;
  rating: number;
};

type TrackDescriptor = {
  id: string;
  title: string;
  section: string | null;
  relativePath: string;
  absolutePath: string;
  streamUrl: string;
};

type BookDescriptor = {
  id: string;
  title: string;
  author: string | null;
  coverFile: string | null;
  relativePath: string;
  tracks: TrackDescriptor[];
};

type BookMetadataRecord = {
  title?: string;
  author?: string;
  coverFile?: string;
};

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.m4b',
  '.aac',
  '.wav',
  '.ogg',
  '.flac',
  '.opus',
]);

const LIBRARY_CACHE_TTL_MS = 30_000;
const MAX_DIRECTORY_DEPTH = 2;
const BOOK_METADATA_FILE = path.join(process.cwd(), 'data', 'book-metadata.json');
const COVER_FILES_DIR = path.join(process.cwd(), 'data', 'covers');

const collator = new Intl.Collator('pt-BR', {
  numeric: true,
  sensitivity: 'base',
});

@Injectable()
export class LibraryService {
  private cachedLibrary:
    | {
        expiresAt: number;
        books: BookDescriptor[];
      }
    | null = null;

  constructor(private readonly databaseService: DatabaseService) {}

  listBooks(userId: number) {
    const books = this.scanLibrary();
    const progress = this.getProgressMap(userId);
    const ratings = this.getRatingsMap(userId);

    return books.map((book) => {
      const completedTracks = book.tracks.filter(
        (track) => progress.get(track.id)?.completed,
      ).length;

      return {
        id: book.id,
        title: book.title,
        author: book.author,
        coverUrl: book.coverFile
          ? `/library/books/${book.id}/cover`
          : null,
        trackCount: book.tracks.length,
        completedTracks,
        isCompleted:
          book.tracks.length > 0 && completedTracks === book.tracks.length,
        rating: ratings.get(book.id) ?? null,
      };
    });
  }

  getBook(userId: number, bookId: string) {
    const books = this.scanLibrary();
    const book = books.find((item) => item.id === bookId);

    if (!book) {
      throw new NotFoundException('Audiolivro nao encontrado.');
    }

    const progress = this.getProgressMap(userId);
    const ratings = this.getRatingsMap(userId);
    const completedTracks = book.tracks.filter(
      (track) => progress.get(track.id)?.completed,
    ).length;

    return {
      id: book.id,
      title: book.title,
      author: book.author,
      coverUrl: book.coverFile
        ? `/library/books/${book.id}/cover`
        : null,
      rating: ratings.get(book.id) ?? null,
      totalTracks: book.tracks.length,
      completedTracks,
      isCompleted: book.tracks.length > 0 && completedTracks === book.tracks.length,
      tracks: book.tracks.map((track) => ({
        id: track.id,
        title: track.title,
        section: track.section,
        streamUrl: track.streamUrl,
        completed: Boolean(progress.get(track.id)?.completed),
        lastPosition: progress.get(track.id)?.last_position ?? 0,
        duration: progress.get(track.id)?.duration ?? 0,
      })),
    };
  }

  updateTrackProgress(
    userId: number,
    trackId: string,
    payload: { position?: number; duration?: number; completed?: boolean },
  ) {
    const track = this.findTrackById(trackId);

    const position = Math.max(0, Math.floor(payload.position ?? 0));
    const duration = Math.max(0, Math.floor(payload.duration ?? 0));
    const completed = Boolean(payload.completed);
    const updatedAt = new Date().toISOString();
    const completedAt = completed ? updatedAt : null;
    const bookId = this.encodeId(track.relativePath.split(path.sep)[0] ?? '');

    this.databaseService.connection
      .prepare(`
        INSERT INTO track_progress (
          user_id,
          book_id,
          track_id,
          completed,
          last_position,
          duration,
          updated_at,
          completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, track_id) DO UPDATE SET
          completed = excluded.completed,
          last_position = excluded.last_position,
          duration = excluded.duration,
          updated_at = excluded.updated_at,
          completed_at = excluded.completed_at
      `)
      .run(
        userId,
        bookId,
        trackId,
        completed ? 1 : 0,
        completed ? duration || position : position,
        duration,
        updatedAt,
        completedAt,
      );

    return this.getBook(userId, bookId);
  }

  rateBook(userId: number, bookId: string, rating: number) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException('A classificacao deve estar entre 1 e 5.');
    }

    const book = this.getBook(userId, bookId);

    if (!book.isCompleted) {
      throw new BadRequestException(
        'A classificacao so pode ser salva apos concluir o audiolivro.',
      );
    }

    this.databaseService.connection
      .prepare(`
        INSERT INTO book_ratings (user_id, book_id, rating, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, book_id) DO UPDATE SET
          rating = excluded.rating,
          updated_at = excluded.updated_at
      `)
      .run(userId, bookId, rating, new Date().toISOString());

    return this.getBook(userId, bookId);
  }

  resolveTrackPath(trackId: string) {
    return this.findTrackById(trackId).absolutePath;
  }

  resolveCoverPath(bookId: string) {
    const books = this.scanLibrary();
    const book = books.find((item) => item.id === bookId);

    if (!book?.coverFile) {
      throw new NotFoundException('Capa nao encontrada.');
    }

    const coverPath = path.join(COVER_FILES_DIR, book.coverFile);

    if (!fs.existsSync(coverPath)) {
      throw new NotFoundException('Capa nao encontrada.');
    }

    return coverPath;
  }

  private findTrackById(trackId: string) {
    const relativePath = this.decodeId(trackId);
    const absolutePath = path.resolve(AUDIOBOOKS_ROOT, relativePath);
    const normalizedRoot = path.resolve(AUDIOBOOKS_ROOT);

    if (!absolutePath.startsWith(normalizedRoot)) {
      throw new BadRequestException('Faixa invalida.');
    }

    if (!fs.existsSync(absolutePath)) {
      throw new NotFoundException('Faixa nao encontrada.');
    }

    const extension = path.extname(absolutePath).toLowerCase();

    if (!AUDIO_EXTENSIONS.has(extension)) {
      throw new BadRequestException('Arquivo de audio nao suportado.');
    }

    return {
      relativePath,
      absolutePath,
    };
  }

  private getProgressMap(userId: number) {
    const rows = this.databaseService.connection
      .prepare(
        `
          SELECT book_id, track_id, completed, last_position, duration
          FROM track_progress
          WHERE user_id = ?
        `,
      )
      .all(userId) as ProgressRow[];

    return new Map(rows.map((row) => [row.track_id, row]));
  }

  private getRatingsMap(userId: number) {
    const rows = this.databaseService.connection
      .prepare(
        `
          SELECT book_id, rating
          FROM book_ratings
          WHERE user_id = ?
        `,
      )
      .all(userId) as RatingRow[];

    return new Map(rows.map((row) => [row.book_id, row.rating]));
  }

  private scanLibrary() {
    if (
      this.cachedLibrary &&
      this.cachedLibrary.expiresAt > Date.now()
    ) {
      return this.cachedLibrary.books;
    }

    if (!fs.existsSync(AUDIOBOOKS_ROOT)) {
      return [];
    }

    const books = fs
      .readdirSync(AUDIOBOOKS_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const absolutePath = path.join(AUDIOBOOKS_ROOT, entry.name);
        const metadata = this.readMetadata(entry.name, absolutePath);
        const tracks = this.collectTracks(entry.name, absolutePath);

        return {
          id: this.encodeId(entry.name),
          title: metadata.title ?? this.inferTitle(entry.name),
          author: metadata.author ?? this.inferAuthor(entry.name),
          coverFile: metadata.coverFile ?? null,
          relativePath: entry.name,
          tracks,
        } satisfies BookDescriptor;
      })
      .filter((book) => book.tracks.length > 0)
      .sort((left, right) => collator.compare(left.title, right.title));

    this.cachedLibrary = {
      expiresAt: Date.now() + LIBRARY_CACHE_TTL_MS,
      books,
    };

    return books;
  }

  private collectTracks(bookRelativePath: string, absolutePath: string) {
    const tracks: TrackDescriptor[] = [];

    const visit = (
      currentRelativePath: string,
      currentAbsolutePath: string,
      depth: number,
    ) => {
      if (depth > MAX_DIRECTORY_DEPTH) {
        return;
      }

      const entries = fs
        .readdirSync(currentAbsolutePath, { withFileTypes: true })
        .sort((left, right) => collator.compare(left.name, right.name));

      for (const entry of entries) {
        const entryAbsolutePath = path.join(currentAbsolutePath, entry.name);
        const entryRelativePath = path.join(currentRelativePath, entry.name);

        if (entry.isDirectory()) {
          visit(entryRelativePath, entryAbsolutePath, depth + 1);
          continue;
        }

        if (!AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          continue;
        }

        const relativeDir = path.dirname(entryRelativePath);
        tracks.push({
          id: this.encodeId(entryRelativePath),
          title: this.inferTitle(path.basename(entry.name, path.extname(entry.name))),
          section:
            relativeDir === bookRelativePath
              ? null
              : this.inferTitle(path.relative(bookRelativePath, relativeDir)),
          relativePath: entryRelativePath,
          absolutePath: entryAbsolutePath,
          streamUrl: `/library/tracks/${this.encodeId(entryRelativePath)}/stream`,
        });
      }
    };

    visit(bookRelativePath, absolutePath, 0);

    return tracks;
  }

  private readMetadata(bookRelativePath: string, bookPath: string) {
    const metadataFiles = ['metadata.json', 'book.json'];
    const indexedMetadata = this.readIndexedMetadata()[bookRelativePath] ?? {};

    for (const fileName of metadataFiles) {
      const filePath = path.join(bookPath, fileName);

      if (!fs.existsSync(filePath)) {
        continue;
      }

      try {
        const content = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
          title?: string;
          author?: string;
          coverFile?: string;
        };

        return {
          title: content.title?.trim() || indexedMetadata.title || null,
          author: content.author?.trim() || indexedMetadata.author || null,
          coverFile: content.coverFile?.trim() || indexedMetadata.coverFile || null,
        };
      } catch {
        return {
          title: indexedMetadata.title || null,
          author: indexedMetadata.author || null,
          coverFile: indexedMetadata.coverFile || null,
        };
      }
    }

    return {
      title: indexedMetadata.title || null,
      author: indexedMetadata.author || null,
      coverFile: indexedMetadata.coverFile || null,
    };
  }

  private readIndexedMetadata() {
    if (!fs.existsSync(BOOK_METADATA_FILE)) {
      return {} as Record<string, BookMetadataRecord>;
    }

    try {
      return JSON.parse(
        fs.readFileSync(BOOK_METADATA_FILE, 'utf8'),
      ) as Record<string, BookMetadataRecord>;
    } catch {
      return {} as Record<string, BookMetadataRecord>;
    }
  }

  private inferTitle(value: string) {
    const normalized = value
      .replaceAll(path.sep, ' / ')
      .replaceAll('_', ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (normalized.includes(' - ')) {
      return normalized.split(' - ').at(-1) ?? normalized;
    }

    return normalized;
  }

  private inferAuthor(value: string) {
    const normalized = value.replaceAll('_', ' ').trim();

    if (normalized.includes(' - ')) {
      return normalized.split(' - ')[0]?.trim() || null;
    }

    return null;
  }

  private encodeId(value: string) {
    return Buffer.from(value, 'utf8').toString('base64url');
  }

  private decodeId(value: string) {
    try {
      return Buffer.from(value, 'base64url').toString('utf8');
    } catch {
      throw new BadRequestException('Identificador invalido.');
    }
  }
}
