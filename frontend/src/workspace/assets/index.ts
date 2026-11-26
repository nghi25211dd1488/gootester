/**
 * GOOtester V13 — Original Studio Chat Brand Vector Asset Registry
 * Zero third-party artwork; paired dark/light theme support via CSS custom properties & currentColor;
 * explicit intrinsic width/height for zero Cumulative Layout Shift (CLS).
 */
import emblem24Url from "./gootester-emblem-24.svg";
import emblem32Url from "./gootester-emblem-32.svg";
import emblem48Url from "./gootester-emblem-48.svg";
import emblem96Url from "./gootester-emblem-96.svg";
import welcomeIllustrationUrl from "./welcome-illustration.svg";
import emptyAppsUrl from "./empty-apps.svg";
import emptyResultsUrl from "./empty-results.svg";
import verifiedStampUrl from "./verified-stamp.svg";
import apkUploadVisualUrl from "./apk-upload-visual.svg";

export interface WorkspaceAssetMeta {
  readonly id: string;
  readonly src: string;
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly reducedMotionFallback: string;
}

export const WORKSPACE_ASSETS = {
  emblem24: {
    id: "v13-emblem-24",
    src: emblem24Url,
    file: "frontend/src/workspace/assets/gootester-emblem-24.svg",
    width: 24,
    height: 24,
    alt: "GOOtester assistant emblem",
    reducedMotionFallback: "Static crisp vector emblem"
  },
  emblem32: {
    id: "v13-emblem-32",
    src: emblem32Url,
    file: "frontend/src/workspace/assets/gootester-emblem-32.svg",
    width: 32,
    height: 32,
    alt: "GOOtester assistant avatar",
    reducedMotionFallback: "Static crisp vector avatar"
  },
  emblem48: {
    id: "v13-emblem-48",
    src: emblem48Url,
    file: "frontend/src/workspace/assets/gootester-emblem-48.svg",
    width: 48,
    height: 48,
    alt: "GOOtester assistant workspace emblem",
    reducedMotionFallback: "Static crisp vector emblem"
  },
  emblem96: {
    id: "v13-emblem-96",
    src: emblem96Url,
    file: "frontend/src/workspace/assets/gootester-emblem-96.svg",
    width: 96,
    height: 96,
    alt: "GOOtester geometric assistant mascot",
    reducedMotionFallback: "Static geometric visor mascot without antenna/visor motion"
  },
  welcomeIllustration: {
    id: "v13-welcome-illustration",
    src: welcomeIllustrationUrl,
    file: "frontend/src/workspace/assets/welcome-illustration.svg",
    width: 360,
    height: 120,
    alt: "GOOtester conversational Android closed testing workspace illustration",
    reducedMotionFallback: "Static first-visit editorial illustration (<= 120px height)"
  },
  emptyApps: {
    id: "v13-empty-apps",
    src: emptyAppsUrl,
    file: "frontend/src/workspace/assets/empty-apps.svg",
    width: 220,
    height: 120,
    alt: "No Android apps connected yet",
    reducedMotionFallback: "Static handset placeholder outline"
  },
  emptyResults: {
    id: "v13-empty-results",
    src: emptyResultsUrl,
    file: "frontend/src/workspace/assets/empty-results.svg",
    width: 220,
    height: 120,
    alt: "Awaiting observed testing results",
    reducedMotionFallback: "Static baseline chart silhouette"
  },
  verifiedStamp: {
    id: "v13-verified-stamp",
    src: verifiedStampUrl,
    file: "frontend/src/workspace/assets/verified-stamp.svg",
    width: 96,
    height: 96,
    alt: "Verified entitlement and report stamp",
    reducedMotionFallback: "Static completed shield checkmark without stroke-draw animation"
  },
  apkUploadVisual: {
    id: "v13-apk-upload-visual",
    src: apkUploadVisualUrl,
    file: "frontend/src/workspace/assets/apk-upload-visual.svg",
    width: 180,
    height: 112,
    alt: "Android APK release upload",
    reducedMotionFallback: "Static APK upload package illustration without arrow pulse"
  }
} as const satisfies Record<string, WorkspaceAssetMeta>;

export type WorkspaceAssetKey = keyof typeof WORKSPACE_ASSETS;
