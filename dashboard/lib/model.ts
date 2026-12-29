import type { Prefs } from "./preferences";
export type Printer = {
  name: string;
  model: string;
  info: string;
  connection: string;
  state: number;
  accepting: boolean;
  shared: boolean;
  message: string;
  status: string;
  blocked: boolean;
  commands: string[];
};
export type Job = {
  id: string;
  cups: number;
  title: string;
  author: string;
  owner: string | null;
  printer: string;
  state: number;
  created: number;
  message: string;
  external: boolean;
  pages: number | null;
  source: string;
  copies: number;
  impressions: number | null;
  bytes: number;
  ink: string | null;
};
export type Member = {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  allowed: string[] | null;
  count: number;
  admin: boolean;
};
export type Snapshot = {
  connectEnabled: boolean;
  devices: {
    id: string;
    name: string;
    version: string;
    created: number;
    seen: number;
    revoked: number | null;
    renew: number;
  }[];
  pendingConnect: {
    author: string;
    started: number | null;
    id: string;
    phase: string;
    title: string;
    printer: string;
  }[];
  uploads: import("./formats").UploadPolicy;
  printers: Printer[];
  jobs: Job[];
  primary: string | null;
  signup: boolean;
  offline: boolean;
  prefs: Prefs;
  mail: boolean;
  publicKey: string;
  members: Member[];
};
export type Discovery = {
  devices: { uri: string; name: string }[];
  models: { id: string; name: string }[];
};
export type Settings = Record<
  string,
  { value: string; choices: { value: string; label: string }[] }
>;
