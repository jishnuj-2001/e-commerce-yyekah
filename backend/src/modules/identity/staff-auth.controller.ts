import {
  Body,
  Controller,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsOptional, IsString, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Public } from '../../common/auth/public.decorator';
import {
  clearStaffAuthCookies,
  readStaffAccessToken,
  readStaffRefreshToken,
  setStaffAuthCookies,
} from '../../common/auth/session-cookies';
import { StaffAuthService } from '../../common/auth/staff-auth.service';
import { IamService } from './iam.service';

class MockLoginDto {
  @IsString()
  role!: string;
}

class CognitoSessionDto {
  @IsString()
  @MinLength(10)
  idToken!: string;

  @IsOptional()
  @IsString()
  refreshToken?: string;
}

@Controller('admin/auth')
export class StaffAuthController {
  constructor(
    private readonly auth: StaffAuthService,
    private readonly config: ConfigService,
    private readonly iam: IamService,
  ) {}

  @Public()
  @Post('mock-login')
  mockLogin(
    @Body() body: MockLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = this.auth.issueMockSession(body.role);
    setStaffAuthCookies(res, this.config, {
      accessToken: session.accessToken,
      refreshToken: null,
    });
    return { ok: true, role: session.role };
  }

  @Public()
  @Post('session')
  async cognitoSession(
    @Body() body: CognitoSessionDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = this.auth.acceptCognitoSession(body);
    await this.iam.assertActiveStaffFromIdToken(session.accessToken);
    setStaffAuthCookies(res, this.config, session, {
      accessMaxAgeMs: 3_600_000,
      refreshMaxAgeMs: 30 * 86_400_000,
    });
    return { ok: true };
  }

  @Public()
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      const access = readStaffAccessToken(req);
      const mock = access ? this.auth.verifyMockAccessToken(access) : null;
      if (!mock) throw new UnauthorizedException('Session expired');
      const session = this.auth.issueMockSession(mock.role);
      setStaffAuthCookies(res, this.config, {
        accessToken: session.accessToken,
        refreshToken: null,
      });
      return { ok: true };
    }

    const refresh = readStaffRefreshToken(req);
    if (!refresh) {
      throw new UnauthorizedException('Session expired');
    }
    const next = await this.auth.refreshCognitoSession(refresh);
    await this.iam.assertActiveStaffFromIdToken(next.accessToken);
    setStaffAuthCookies(res, this.config, next, {
      accessMaxAgeMs: 3_600_000,
      refreshMaxAgeMs: 30 * 86_400_000,
    });
    return { ok: true };
  }

  @Public()
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    clearStaffAuthCookies(res, this.config);
    return { ok: true };
  }
}
