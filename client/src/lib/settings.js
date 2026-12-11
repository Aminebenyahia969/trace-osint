// Operator preferences stored in this browser.
export const DEFAULT_SETTINGS = {
  maxVerifyHosts: 300,
  mapSubdomainLimit: 40,
};

export const SETTING_LIMITS = {
  maxVerifyHosts: { min: 10, max: 2000 },
  mapSubdomainLimit: { min: 0, max: 150 },
};
