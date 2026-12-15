import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CaptchaService } from './captcha.service.js';
import { CaptchaUnavailableError } from './captcha.types.js';

class CaptchaConfigResponse {
  provider!: 'turnstile' | 'recaptcha' | 'off';
  siteKey!: string | null;
}

@ApiTags('captcha')
@Controller('captcha')
export class CaptchaController {
  constructor(private readonly captcha: CaptchaService) {}

  /** Which captcha the website must show (public key only). Changes when Super Admin switches the provider. */
  @Get('config')
  @ApiOkResponse({ type: CaptchaConfigResponse })
  async config(): Promise<CaptchaConfigResponse> {
    try {
      return await this.captcha.publicConfig();
    } catch (e) {
      // Chosen provider has no keys in the Environment Variables: nothing that needs captcha can work (fail closed).
      if (e instanceof CaptchaUnavailableError) throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE' });
      throw e;
    }
  }
}
