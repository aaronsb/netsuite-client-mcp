export type Role = {
  companyId: string;
  employeeId: string;
  roleId: string;
  active: boolean;
};

export type SessionInfo = {
  authenticated: boolean;
  /** Seconds until the session idles out. */
  idleSecondsRemaining: number;
  /** Seconds until the session hits its absolute lifetime cap. */
  absoluteSecondsRemaining: number;
  roles: Role[];
  csrfToken: string;
};
