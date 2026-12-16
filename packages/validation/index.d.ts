export declare const LIMITS: Readonly<{ email: number; emailLocal: number; otp: number; phone: number }>;
export declare function cleanEmail(value: unknown): string;
export declare function isEmail(value: unknown): boolean;
export declare function emailDomain(value: unknown): string;
export declare function normalizeEmail(value: unknown): string;
export declare function cleanPhoneInput(value: unknown): string;
export declare function isIndianMobile(value: unknown): boolean;
export declare function cleanOtpInput(value: unknown): string;
export declare function isOtp(value: unknown): boolean;
