import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG, type AppConfig } from '../config.js';

class SupportContactResponse {
  /** +91 number for the Call button, or null when Aangan has not set one yet. */
  phone!: string | null;
  /** +91 number for the WhatsApp button, or null. */
  whatsapp!: string | null;
}

@ApiTags('support')
@Controller('support')
export class SupportController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Aangan's own support number for the Call / WhatsApp buttons of the account state screens. Public. */
  @Get('contact')
  @ApiOkResponse({ type: SupportContactResponse })
  contact(): SupportContactResponse {
    return { phone: this.config.support.phone, whatsapp: this.config.support.whatsapp };
  }
}
