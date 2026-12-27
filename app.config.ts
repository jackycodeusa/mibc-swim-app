import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json holds the settings. This only changes them for the website on
 * GitHub Pages (.github/workflows/website.yml), which serves plain files under
 * a folder (https://NAME.github.io/mibc-swim-app/): WEB_BASE_PATH is that
 * folder. Without it, nothing here changes.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = process.env.WEB_BASE_PATH;
  if (!baseUrl) return config as ExpoConfig;
  return {
    ...(config as ExpoConfig),
    web: { ...config.web, output: 'static' },
    experiments: { ...config.experiments, baseUrl },
  };
};
