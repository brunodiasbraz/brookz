import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  AudioLines,
  BadgeInfo,
  BookAudio,
  Expand,
  LibraryBig,
  LogOut,
  Play,
  RefreshCw,
  Star,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";

const API_URL = (
  import.meta.env.VITE_API_URL ?? "http://localhost:3200/api"
).replace(/\/$/, "");
const TOKEN_STORAGE_KEY = "audiobook-library-token";

type AuthResponse = {
  token: string;
  user: {
    id: number;
    email: string;
  };
};

type User = AuthResponse["user"];

type BookSummary = {
  id: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  trackCount: number;
  completedTracks: number;
  isCompleted: boolean;
  rating: number | null;
};

type Track = {
  id: string;
  title: string;
  section: string | null;
  streamUrl: string;
  completed: boolean;
  lastPosition: number;
  duration: number;
};

type BookDetail = {
  id: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  rating: number | null;
  totalTracks: number;
  completedTracks: number;
  isCompleted: boolean;
  tracks: Track[];
};

function App() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem(TOKEN_STORAGE_KEY),
  );
  const [user, setUser] = useState<User | null>(null);
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedBook, setSelectedBook] = useState<BookDetail | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [appError, setAppError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingProgress, setIsSavingProgress] = useState(false);
  const [currentView, setCurrentView] = useState<"shelf" | "book">("shelf");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedPositionRef = useRef(0);

  const activeTrack = useMemo(
    () =>
      selectedBook?.tracks.find((track) => track.id === activeTrackId) ?? null,
    [activeTrackId, selectedBook],
  );

  useEffect(() => {
    lastSavedPositionRef.current = 0;
  }, [activeTrackId]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setBooks([]);
      setSelectedBookId(null);
      setSelectedBook(null);
      setActiveTrackId(null);
      setCurrentView("shelf");
      return;
    }

    void bootstrapSession(token);
  }, [token]);

  useEffect(() => {
    if (!selectedBookId || !token) {
      setSelectedBook(null);
      return;
    }

    void loadBook(selectedBookId, token);
  }, [selectedBookId, token]);

  async function bootstrapSession(currentToken: string) {
    setIsLoading(true);
    setAppError(null);

    try {
      const meResponse = await api<{ user: User }>("/auth/me", {
        token: currentToken,
      });
      setUser(meResponse.user);
      await loadBooks(currentToken);
    } catch (error) {
      resetSession();
      setAuthError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }

  async function loadBooks(currentToken = token) {
    if (!currentToken) {
      return;
    }

    const data = await api<BookSummary[]>("/library/books", {
      token: currentToken,
    });

    setBooks(data);

    if (!selectedBookId && data.length > 0) {
      setSelectedBookId(data[0].id);
      return;
    }

    if (selectedBookId && !data.some((book) => book.id === selectedBookId)) {
      setSelectedBookId(data[0]?.id ?? null);
    }
  }

  async function loadBook(bookId: string, currentToken = token) {
    if (!currentToken) {
      return;
    }

    try {
      const data = await api<BookDetail>(`/library/books/${bookId}`, {
        token: currentToken,
      });

      setSelectedBook(data);

      if (!activeTrackId && data.tracks.length > 0) {
        setActiveTrackId(data.tracks[0].id);
      }

      if (
        activeTrackId &&
        !data.tracks.some((track) => track.id === activeTrackId)
      ) {
        setActiveTrackId(data.tracks[0]?.id ?? null);
      }
    } catch (error) {
      setAppError(getErrorMessage(error));
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setAuthError(null);

    try {
      const endpoint = authMode === "login" ? "/auth/login" : "/auth/register";
      const response = await api<AuthResponse>(endpoint, {
        method: "POST",
        body: { email, password },
      });

      localStorage.setItem(TOKEN_STORAGE_KEY, response.token);
      setToken(response.token);
      setUser(response.user);
      setEmail("");
      setPassword("");
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRefresh() {
    if (!token) {
      return;
    }

    setIsLoading(true);
    setAppError(null);

    try {
      await loadBooks(token);
      if (selectedBookId) {
        await loadBook(selectedBookId, token);
      }
    } catch (error) {
      setAppError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }

  async function saveProgress(completed = false) {
    if (!token || !activeTrack || !audioRef.current || isSavingProgress) {
      return null;
    }

    const currentTime = Math.floor(audioRef.current.currentTime ?? 0);
    const duration = Math.floor(
      audioRef.current.duration || activeTrack.duration || 0,
    );

    if (
      !completed &&
      Math.abs(currentTime - lastSavedPositionRef.current) < 15
    ) {
      return null;
    }

    setIsSavingProgress(true);

    try {
      const updatedBook = await api<BookDetail>(
        `/library/tracks/${encodeURIComponent(activeTrack.id)}/progress`,
        {
          method: "POST",
          token,
          body: {
            position: currentTime,
            duration,
            completed,
          },
        },
      );

      lastSavedPositionRef.current = currentTime;
      applyBookUpdate(updatedBook);
      return updatedBook;
    } catch (error) {
      setAppError(getErrorMessage(error));
      return null;
    } finally {
      setIsSavingProgress(false);
    }
  }

  async function handleTrackEnded() {
    const currentBook = selectedBook;
    const currentTrackId = activeTrackId;

    if (!currentBook || !currentTrackId) {
      return;
    }

    const updatedBook = await saveProgress(true);
    const nextBook = updatedBook ?? currentBook;
    const currentTrackIndex = nextBook.tracks.findIndex(
      (track) => track.id === currentTrackId,
    );
    const nextTrack = nextBook.tracks[currentTrackIndex + 1] ?? null;

    if (nextTrack) {
      setActiveTrackId(nextTrack.id);
      return;
    }

    setActiveTrackId(currentTrackId);
  }

  async function handleRating(rating: number) {
    if (!token || !selectedBook) {
      return;
    }

    try {
      const updatedBook = await api<BookDetail>(
        `/library/books/${selectedBook.id}/rating`,
        {
          method: "POST",
          token,
          body: { rating },
        },
      );

      applyBookUpdate(updatedBook);
    } catch (error) {
      setAppError(getErrorMessage(error));
    }
  }

  function applyBookUpdate(updatedBook: BookDetail) {
    setSelectedBook(updatedBook);
    setBooks((currentBooks) =>
      currentBooks.map((book) =>
        book.id === updatedBook.id
          ? {
              ...book,
              title: updatedBook.title,
              author: updatedBook.author,
              coverUrl: updatedBook.coverUrl,
              completedTracks: updatedBook.completedTracks,
              isCompleted: updatedBook.isCompleted,
              rating: updatedBook.rating,
              trackCount: updatedBook.totalTracks,
            }
          : book,
      ),
    );
  }

  function openBook(bookId: string) {
    setSelectedBookId(bookId);
    setCurrentView("book");
  }

  function resetSession() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setBooks([]);
    setSelectedBookId(null);
    setSelectedBook(null);
    setActiveTrackId(null);
    setCurrentView("shelf");
  }

  if (!token || !user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-6xl items-center px-4 py-10">
        <section className="grid w-full gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[32px] border border-white/60 bg-white/50 p-8 shadow-panel backdrop-blur">
            <Badge variant="accent" className="mb-4 w-fit">
              Biblioteca pessoal de audiolivros
            </Badge>
            <h1 className="max-w-xl font-serif text-5xl leading-tight text-foreground">
              Sua coleção local vira uma estante com capas, progresso e leitura
              concluída.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              A aplicação monta a estante a partir de{" "}
              <span className="font-semibold text-foreground">
                /home/brunobraz/Músicas/
              </span>{" "}
              e salva progresso e classificação no SQLite.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              <Feature
                icon={<LibraryBig className="size-5" />}
                title="Estante"
                text="Todos os audiolivros da coleção local em uma única tela."
              />
              <Feature
                icon={<AudioLines className="size-5" />}
                title="Player"
                text="Marca capítulos lidos e avança automaticamente para a próxima faixa."
              />
              <Feature
                icon={<Star className="size-5" />}
                title="Capas e autor"
                text="Metadados enriquecidos com capa baixada localmente."
              />
            </div>
          </div>

          <Card className="border-white/70 bg-white/80">
            <CardHeader>
              <CardDescription>Acesso</CardDescription>
              <CardTitle>
                {authMode === "login" ? "Entrar" : "Criar conta"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-6 flex rounded-full bg-secondary p-1">
                <button
                  className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold ${
                    authMode === "login"
                      ? "bg-white text-foreground shadow-sm"
                      : "text-muted-foreground"
                  }`}
                  onClick={() => setAuthMode("login")}
                  type="button"
                >
                  Login
                </button>
                <button
                  className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold ${
                    authMode === "register"
                      ? "bg-white text-foreground shadow-sm"
                      : "text-muted-foreground"
                  }`}
                  onClick={() => setAuthMode("register")}
                  type="button"
                >
                  Cadastro
                </button>
              </div>

              <form className="space-y-4" onSubmit={handleAuthSubmit}>
                <Input
                  type="email"
                  placeholder="voce@email.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <Input
                  type="password"
                  placeholder="Senha com ao menos 6 caracteres"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {authError ? (
                  <p className="text-sm text-red-700">{authError}</p>
                ) : null}
                <Button
                  className="w-full"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting
                    ? "Enviando..."
                    : authMode === "login"
                      ? "Entrar na biblioteca"
                      : "Criar acesso"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 md:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-4 rounded-[32px] border border-white/60 bg-white/55 p-6 shadow-panel backdrop-blur lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Badge variant="accent" className="mb-3 w-fit">
            Biblioteca local
          </Badge>
          <h1 className="font-serif text-4xl">Minha estante de audiolivros</h1>
          <p className="mt-2 text-muted-foreground">
            Explore a coleção local e abra cada audiolivro para ver as faixas e
            ouvir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge className="gap-2">
            <UserRound className="size-4" />
            {user.email}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            type="button"
          >
            <RefreshCw className="mr-2 size-4" />
            Atualizar
          </Button>
          <Button variant="ghost" onClick={resetSession} type="button">
            <LogOut className="mr-2 size-4" />
            Sair
          </Button>
        </div>
      </header>

      {appError ? (
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {appError}
        </div>
      ) : null}

      {currentView === "shelf" ? (
        <section>
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-3xl">Estante</h2>
              <p className="text-sm text-muted-foreground">
                {books.length} audiolivros disponíveis
              </p>
            </div>
            {isLoading ? <Badge>Sincronizando...</Badge> : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {books.map((book) => {
              const progressValue =
                book.trackCount === 0
                  ? 0
                  : (book.completedTracks / book.trackCount) * 100;

              return (
                <button
                  key={book.id}
                  className="text-left transition-transform hover:-translate-y-1"
                  onClick={() => openBook(book.id)}
                  type="button"
                >
                  <Card className="h-full overflow-hidden border-white/70 bg-white/80">
                    <div className="aspect-[3/4] bg-secondary/60">
                      {book.coverUrl ? (
                        <img
                          alt={`Capa de ${book.title}`}
                          className="h-full w-full object-cover"
                          src={`${API_URL}${book.coverUrl}?token=${encodeURIComponent(token)}`}
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-secondary text-primary">
                          <BookAudio className="size-14" />
                        </div>
                      )}
                    </div>
                    <CardHeader className="p-4">
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <Badge
                          variant={book.isCompleted ? "success" : "default"}
                        >
                          {book.isCompleted
                            ? "Reproduzido"
                            : `${book.completedTracks}/${book.trackCount} faixas`}
                        </Badge>
                        <span className="text-sm font-semibold text-muted-foreground">
                          {renderRating(book.rating)}
                        </span>
                      </div>
                      <CardTitle className="text-lg">{book.title}</CardTitle>
                      <CardDescription>
                        {book.author ?? "Autor não informado"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 p-4 pt-0">
                      <Progress value={progressValue} />
                      <p className="text-sm text-muted-foreground">
                        Classificação:{" "}
                        <span className="font-semibold text-foreground">
                          {renderRating(book.rating)}
                        </span>
                      </p>
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              onClick={() => setCurrentView("shelf")}
              type="button"
            >
              <ArrowLeft className="mr-2 size-4" />
              Voltar para a estante
            </Button>
            {selectedBook?.isCompleted ? (
              <Badge variant="success">Audiolivro lido</Badge>
            ) : null}
          </div>

          <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
            <Card className="border-white/70 bg-white/80">
              <CardHeader>
                <CardDescription>Faixas do audiolivro</CardDescription>
                <CardTitle>{selectedBook?.title ?? "Carregando..."}</CardTitle>
                <CardDescription>
                  {selectedBook?.author ?? "Autor não informado"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {selectedBook?.coverUrl ? (
                  <div className="flex gap-4 rounded-[20px] bg-secondary/55 p-4">
                    <img
                      alt={`Capa de ${selectedBook.title}`}
                      className="h-32 w-24 rounded-2xl object-cover shadow-sm"
                      src={`${API_URL}${selectedBook.coverUrl}?token=${encodeURIComponent(token)}`}
                    />
                    <div className="grid flex-1 gap-3 sm:grid-cols-3">
                      <Stat
                        title="Faixas"
                        value={String(selectedBook.totalTracks)}
                      />
                      <Stat
                        title="Concluídas"
                        value={String(selectedBook.completedTracks)}
                      />
                      <Stat
                        title="Nota"
                        value={renderRating(selectedBook.rating)}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="max-h-[70vh] space-y-2 overflow-auto pr-1">
                  {selectedBook?.tracks.map((track, index) => (
                    <button
                      key={track.id}
                      className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                        activeTrackId === track.id
                          ? "border-primary bg-white"
                          : "border-border/80 bg-white/45 hover:bg-white/70"
                      }`}
                      onClick={() => setActiveTrackId(track.id)}
                      type="button"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {index + 1}. {track.title}
                        </p>
                        <p className="truncate text-sm text-muted-foreground">
                          {track.section ?? "Faixa principal"}
                        </p>
                      </div>
                      {track.completed ? (
                        <Badge variant="success">Reproduzido</Badge>
                      ) : (
                        <Badge
                          variant={
                            track.lastPosition > 0 ? "accent" : "default"
                          }
                        >
                          {track.lastPosition > 0 ? "Em andamento" : "Pendente"}
                        </Badge>
                      )}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <PlayerPanel
                activeTrack={activeTrack}
                audioRef={audioRef}
                compact={false}
                coverUrl={selectedBook?.coverUrl ?? null}
                onEnded={handleTrackEnded}
                onPause={() => void saveProgress(false)}
                onResumeBook={() => setCurrentView("book")}
                onTimeUpdate={() => void saveProgress(false)}
                selectedBook={selectedBook}
                token={token}
              />

              {selectedBook?.isCompleted ? (
                <Card className="border-white/70 bg-white/80">
                  <CardHeader>
                    <CardDescription>Classificação final</CardDescription>
                    <CardTitle>Avalie este audiolivro</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          className={`rounded-full border px-4 py-2 text-sm font-semibold ${
                            selectedBook.rating === value
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-white"
                          }`}
                          onClick={() => void handleRating(value)}
                          type="button"
                        >
                          {value} estrela{value > 1 ? "s" : ""}
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </div>
        </section>
      )}

      {currentView === "shelf" && activeTrack && selectedBook ? (
        <PlayerPanel
          activeTrack={activeTrack}
          audioRef={audioRef}
          compact
          coverUrl={selectedBook.coverUrl}
          onEnded={handleTrackEnded}
          onPause={() => void saveProgress(false)}
          onResumeBook={() => setCurrentView("book")}
          onTimeUpdate={() => void saveProgress(false)}
          selectedBook={selectedBook}
          token={token}
        />
      ) : null}
    </main>
  );
}

function PlayerPanel({
  activeTrack,
  audioRef,
  compact,
  coverUrl,
  onEnded,
  onPause,
  onResumeBook,
  onTimeUpdate,
  selectedBook,
  token,
}: {
  activeTrack: Track | null;
  audioRef: RefObject<HTMLAudioElement | null>;
  compact: boolean;
  coverUrl: string | null;
  onEnded: () => void | Promise<void>;
  onPause: () => void;
  onResumeBook: () => void;
  onTimeUpdate: () => void;
  selectedBook: BookDetail | null;
  token: string;
}) {
  if (!activeTrack) {
    return null;
  }

  return (
    <Card
      className={
        compact
          ? "fixed bottom-4 right-4 z-50 w-[min(420px,calc(100vw-2rem))] border-white/80 bg-white/95 shadow-2xl backdrop-blur"
          : "border-white/70 bg-white/80"
      }
    >
      <CardHeader className={compact ? "p-4 pb-2" : undefined}>
        <div className="flex items-start gap-3">
          {coverUrl ? (
            <img
              alt={`Capa de ${selectedBook?.title ?? "Audiolivro"}`}
              className={`rounded-2xl object-cover shadow-sm ${compact ? "h-14 w-14" : "h-16 w-12"}`}
              src={`${API_URL}${coverUrl}?token=${encodeURIComponent(token)}`}
            />
          ) : (
            <div
              className={`flex items-center justify-center rounded-2xl bg-secondary text-primary ${
                compact ? "h-14 w-14" : "h-16 w-12"
              }`}
            >
              <Play className="size-5" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <CardDescription>
              {compact ? (selectedBook?.title ?? "Reproduzindo") : "Player"}
            </CardDescription>
            <CardTitle className={compact ? "line-clamp-1 text-lg" : undefined}>
              {activeTrack.title}
            </CardTitle>
            <CardDescription className="line-clamp-1">
              {activeTrack.section ?? selectedBook?.title ?? "Faixa atual"}
            </CardDescription>
          </div>

          {compact ? (
            <Button onClick={onResumeBook} type="button" variant="ghost">
              <Expand className="size-4" />
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className={compact ? "space-y-3 p-4 pt-1" : "space-y-4"}>
        {!compact ? (
            <div className="flex items-center rounded-3xl bg-secondary/60 p-4">
              <BadgeInfo className="mr-2" />
              <span className="text-sm text-muted-foreground px-3">
                Ao terminar, a faixa será marcada como "Reproduzida" e a próxima
                começará automaticamente.
              </span>
            </div>
        ) : null}

        <audio
          key={activeTrack.id}
          autoPlay
          ref={audioRef}
          className="w-full"
          controls
          preload="metadata"
          src={`${API_URL}${activeTrack.streamUrl}?token=${encodeURIComponent(token)}`}
          onEnded={() => void onEnded()}
          onPause={onPause}
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={() => {
            if (!audioRef.current) {
              return;
            }

            if (
              activeTrack.lastPosition > 0 &&
              activeTrack.lastPosition < audioRef.current.duration
            ) {
              audioRef.current.currentTime = activeTrack.lastPosition;
            }
          }}
        />
      </CardContent>
    </Card>
  );
}

function Feature({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-3xl border border-white/60 bg-white/60 p-4">
      <div className="mb-3 flex size-10 items-center justify-center rounded-2xl bg-secondary text-primary">
        {icon}
      </div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Stat({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-3xl bg-white/70 p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
        {title}
      </p>
      <p className="mt-2 text-2l font-semibold">{value}</p>
    </div>
  );
}

function renderRating(rating: number | null) {
  return rating ? `${rating}/5` : "Sem avaliação";
}

async function api<T>(
  path: string,
  options?: {
    method?: string;
    token?: string;
    body?: unknown;
  },
) {
  const response = await fetch(`${API_URL}${path}`, {
    method: options?.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const message = Array.isArray(payload?.message)
      ? payload?.message.join(", ")
      : payload?.message;
    throw new Error(message ?? "Nao foi possivel concluir a requisicao.");
  }

  return (await response.json()) as T;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  return "Ocorreu um erro inesperado.";
}

export default App;
