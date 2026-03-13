import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { DatabaseService } from '../database/database.service';
import { JWT_SECRET } from '../config';
import type { JwtPayload } from './auth.types';

type UserRow = {
  id: number;
  email: string;
  password_hash: string;
};

@Injectable()
export class AuthService {
  constructor(private readonly databaseService: DatabaseService) {}

  async register(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      throw new BadRequestException('Email e senha sao obrigatorios.');
    }

    if (password.length < 6) {
      throw new BadRequestException('A senha deve ter ao menos 6 caracteres.');
    }

    const existingUser = this.databaseService.connection
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedEmail);

    if (existingUser) {
      throw new ConflictException('Este email ja esta em uso.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = this.databaseService.connection
      .prepare(
        'INSERT INTO users (email, password_hash) VALUES (?, ?)',
      )
      .run(normalizedEmail, passwordHash);

    return this.issueAuthResponse({
      id: Number(result.lastInsertRowid),
      email: normalizedEmail,
      password_hash: passwordHash,
    });
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = this.databaseService.connection
      .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
      .get(normalizedEmail) as UserRow | undefined;

    if (!user) {
      throw new UnauthorizedException('Credenciais invalidas.');
    }

    const isValid = await bcrypt.compare(password, user.password_hash);

    if (!isValid) {
      throw new UnauthorizedException('Credenciais invalidas.');
    }

    return this.issueAuthResponse(user);
  }

  getUserFromToken(token: string) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);

      if (
        !payload ||
        typeof payload === 'string' ||
        typeof payload.sub !== 'number' ||
        typeof payload.email !== 'string'
      ) {
        throw new UnauthorizedException('Sessao invalida.');
      }

      const user = this.databaseService.connection
        .prepare('SELECT id, email FROM users WHERE id = ?')
        .get(payload.sub) as { id: number; email: string } | undefined;

      if (!user) {
        throw new UnauthorizedException('Sessao invalida.');
      }

      return user;
    } catch {
      throw new UnauthorizedException('Sessao invalida.');
    }
  }

  private issueAuthResponse(user: UserRow) {
    const token = jwt.sign(
      {
        sub: user.id,
        email: user.email,
      } satisfies JwtPayload,
      JWT_SECRET,
      { expiresIn: '7d' },
    );

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
      },
    };
  }
}
