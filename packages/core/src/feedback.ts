import { Linking, Platform } from 'react-native';

export const GAMERBOY_SUPPORT_EMAIL = 'mattbriselli@gmail.com';
export const GAMERBOY_SUPPORT_URL = 'https://mattbriselli.github.io/GamerBoy/';

export interface FeedbackContext {
  appName: string;
  appVersion?: string;
  extra?: string;
}

/**
 * Opens the user's email client pre-addressed to GamerBoy support with
 * lightweight app/platform context. Falls back to the web support page
 * if no mail client is configured on the device.
 */
export async function openFeedbackEmail(
  ctx: FeedbackContext
): Promise<void> {
  const subject = encodeURIComponent(`${ctx.appName} Feedback`);
  const details = [
    '',
    '',
    '---',
    `App: ${ctx.appName}${ctx.appVersion ? ` v${ctx.appVersion}` : ''}`,
    `Platform: ${Platform.OS} ${String(Platform.Version)}`,
    ...(ctx.extra ? [ctx.extra] : []),
  ].join('\n');
  const mailtoUrl = `mailto:${GAMERBOY_SUPPORT_EMAIL}?subject=${subject}&body=${encodeURIComponent(details)}`;

  try {
    const canOpenMail = await Linking.canOpenURL(mailtoUrl);
    if (canOpenMail) {
      await Linking.openURL(mailtoUrl);
      return;
    }
  } catch {
    // Fall through to web support page
  }

  try {
    await Linking.openURL(GAMERBOY_SUPPORT_URL);
  } catch {
    // Non-fatal
  }
}

/**
 * Opens the App Store / Play Store "Write a Review" screen directly when the
 * user taps an explicit "Rate App" button.
 */
export async function openStoreReviewPage(options: {
  iosAppId?: string;
  androidPackage?: string;
}): Promise<void> {
  const url =
    Platform.OS === 'android' && options.androidPackage
      ? `https://play.google.com/store/apps/details?id=${options.androidPackage}&showAllReviews=true`
      : options.iosAppId
        ? `https://apps.apple.com/app/apple-store/id${options.iosAppId}?action=write-review`
        : GAMERBOY_SUPPORT_URL;

  try {
    await Linking.openURL(url);
  } catch {
    // Non-fatal
  }
}
