// Outgoing email over SMTP (Mailpit in development).
import nodemailer from "nodemailer";

export interface OutgoingMail {
  /** Overrides the mailer's sender. */
  from?: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface Mailer {
  send(mail: OutgoingMail): Promise<void>;
}

export function createSmtpMailer(url: string, from: string | null): Mailer {
  const transport = nodemailer.createTransport(url);
  return {
    async send(mail) {
      await transport.sendMail({ ...mail, from: mail.from ?? from ?? "W4 <hello@w4.local>" });
    },
  };
}
