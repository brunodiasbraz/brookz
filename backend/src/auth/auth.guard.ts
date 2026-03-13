import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    const queryToken =
      typeof request.query.token === 'string' ? request.query.token : null;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length)
      : queryToken;

    if (!token) {
      throw new UnauthorizedException('Token nao informado.');
    }

    const user = this.authService.getUserFromToken(token);
    request.user = {
      sub: user.id,
      email: user.email,
    };

    return true;
  }
}
