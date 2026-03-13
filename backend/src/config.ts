import path from 'node:path';

export const AUDIOBOOKS_ROOT =
  process.env.AUDIOBOOKS_ROOT ?? '/home/brunobraz/Músicas';

export const DATABASE_PATH =
  process.env.DATABASE_PATH ??
  path.join(process.cwd(), 'data', 'audiobook-library.sqlite');

export const JWT_SECRET =
  process.env.JWT_SECRET ?? 'change-this-secret-in-production';
