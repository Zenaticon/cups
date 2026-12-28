export type Printer = {
  name: string;
  model: string;
  info: string;
  connection: string;
  state: number;
  accepting: boolean;
  shared: boolean;
  message: string;
};
export type Job = {
  id: string;
  cups: number;
  title: string;
  author: string;
  printer: string;
  state: number;
  created: number;
  message: string;
  external: boolean;
};
export type Snapshot = {
  printers: Printer[];
  jobs: Job[];
  primary: string | null;
  signup: boolean;
  offline: boolean;
};
export type Discovery = {
  devices: { uri: string; name: string }[];
  models: { id: string; name: string }[];
};
export type Settings = Record<
  string,
  { value: string; choices: { value: string; label: string }[] }
>;
