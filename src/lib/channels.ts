export const MESSAGE_CHANNELS = [
  "email",
  "instagram",
  "facebook",
  "whatsapp",
  "phone",
] as const;

export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
