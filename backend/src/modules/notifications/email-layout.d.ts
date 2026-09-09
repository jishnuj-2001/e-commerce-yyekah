export type EmailLineItem = {
    productName: string;
    size: string;
    quantity: number;
    unitPaise: number;
    imageUrl?: string | null;
};
export type EmailMetaRow = {
    label: string;
    value: string;
    mono?: boolean;
};
export declare function escapeEmailText(s: string): string;
export declare function storefrontPublicUrl(): string;
export declare function storefrontPath(path: string): string;
/** Path or already-absolute https URL → absolute storefront URL. */
export declare function absoluteStorefrontHref(pathOrUrl: string): string;
export declare function orderAccountUrl(orderNumber: string): string;
/** @deprecated Public courier URLs are not used in customer mail. */
export declare function delhiveryTrackUrl(awb: string): string;
export declare function formatInrPaise(paise: number): string;
export declare function formatEmailDate(d: Date | string | null | undefined): string;
export declare function formatOtpDisplay(code: string): string;
/** Full-width ink bar — sentence case, 16px type. */
export declare function emailCta(href: string, label: string): string;
export declare function emailH1(text: string): string;
export declare function emailLead(text: string): string;
export declare function emailNote(text: string): string;
export declare function emailMuted(html: string): string;
export declare function emailMetaTable(rows: EmailMetaRow[]): string;
export declare function emailItemRows(items: EmailLineItem[]): string;
export declare function emailQuote(bodyHtml: string, label?: string): string;
export declare function emailOtpBody(codeDisplayHandlebars: string): string;
export type CouldntShipKind = 'pack_fail' | 'short_pick';
export declare const ORDER_EMAIL_COPY: {
    readonly confirmedH1: string;
    readonly confirmedLead: string;
    readonly confirmedNote: string;
    readonly cancelledH1: string;
    readonly cancelledLead: string;
    readonly shippedH1: string;
    readonly shippedLead: string;
    readonly shippedCta: string;
    readonly shippedPreheaderFallback: string;
    readonly questionRejectedH1: string;
    readonly questionRejectedLead: string;
    readonly rtoLead: string;
};
export declare function couldntShipCopy(kind: CouldntShipKind): {
    headline: string;
    lead: string;
    subjectPrefix: string;
    preheader: string;
};
export declare const SUPPORT_STATUS_COPY: Record<string, {
    headline: string;
    lead: string;
    ctaLabel: string;
}>;
export declare function wrapBrandedEmail(params: {
    bodyHtml: string;
    logoUrl?: string | null;
    footerNote?: string;
    preheader?: string;
    /** OTP and all contemporary templates stay ink-on-white. */
    forceLight?: boolean;
}): string;
/** SES Handlebars shell — logoUrl is a template variable. */
export declare function sesBrandShell(bodyHtml: string, opts?: {
    preheader?: string;
    forceLight?: boolean;
    footerNote?: string;
}): string;
export type SesTemplateSpec = {
    id: string;
    name: string;
    subject: string;
    html: string;
    text: string;
};
export declare const SES_TEMPLATE_SPECS: SesTemplateSpec[];
