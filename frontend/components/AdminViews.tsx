export type SubmitFn = (
  op: string,
  fields?: Record<string, unknown>,
  form?: HTMLFormElement,
) => Promise<boolean>;

export type InviteNotice = {
  token: string;
  role: string;
  email: string;
  status: string;
};

export { SitesView } from "./SitesView";
export { UsersView } from "./UsersView";
export { AuditView } from "./AuditView";
