import fs from 'node:fs';
import path from 'node:path';
import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { LibraryService } from './library.service';

@UseGuards(AuthGuard)
@Controller('library')
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get('books')
  listBooks(@Req() request: AuthenticatedRequest) {
    return this.libraryService.listBooks(request.user.sub);
  }

  @Get('books/:bookId')
  getBook(
    @Req() request: AuthenticatedRequest,
    @Param('bookId') bookId: string,
  ) {
    return this.libraryService.getBook(request.user.sub, bookId);
  }

  @Post('books/:bookId/rating')
  rateBook(
    @Req() request: AuthenticatedRequest,
    @Param('bookId') bookId: string,
    @Body() body: { rating?: number },
  ) {
    return this.libraryService.rateBook(
      request.user.sub,
      bookId,
      Number(body.rating),
    );
  }

  @Post('tracks/:trackId/progress')
  updateTrackProgress(
    @Req() request: AuthenticatedRequest,
    @Param('trackId') trackId: string,
    @Body() body: { position?: number; duration?: number; completed?: boolean },
  ) {
    return this.libraryService.updateTrackProgress(
      request.user.sub,
      trackId,
      body,
    );
  }

  @Get('tracks/:trackId/stream')
  streamTrack(
    @Param('trackId') trackId: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const audioPath = this.libraryService.resolveTrackPath(trackId);
    const stat = fs.statSync(audioPath);
    const range = request.headers.range;
    const contentType = this.getContentType(audioPath);

    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Content-Type', contentType);

    if (!range) {
      response.setHeader('Content-Length', stat.size);
      fs.createReadStream(audioPath).pipe(response);
      return;
    }

    const [startValue, endValue] = range.replace('bytes=', '').split('-');
    const start = Number(startValue);
    const end = endValue ? Number(endValue) : stat.size - 1;

    if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
      response.status(416).end();
      return;
    }

    response.status(206);
    response.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    response.setHeader('Content-Length', end - start + 1);
    fs.createReadStream(audioPath, { start, end }).pipe(response);
  }

  @Get('books/:bookId/cover')
  coverBook(
    @Param('bookId') bookId: string,
    @Res() response: Response,
  ) {
    const coverPath = this.libraryService.resolveCoverPath(bookId);
    response.setHeader('Content-Type', this.getImageContentType(coverPath));
    fs.createReadStream(coverPath).pipe(response);
  }

  private getContentType(filePath: string) {
    if (filePath.endsWith('.m4a') || filePath.endsWith('.m4b')) {
      return 'audio/mp4';
    }

    if (filePath.endsWith('.ogg') || filePath.endsWith('.opus')) {
      return 'audio/ogg';
    }

    if (filePath.endsWith('.wav')) {
      return 'audio/wav';
    }

    if (filePath.endsWith('.flac')) {
      return 'audio/flac';
    }

    return 'audio/mpeg';
  }

  private getImageContentType(filePath: string) {
    const extension = path.extname(filePath).toLowerCase();

    if (extension === '.png') {
      return 'image/png';
    }

    if (extension === '.webp') {
      return 'image/webp';
    }

    return 'image/jpeg';
  }
}
