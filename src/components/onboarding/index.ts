/**
 * Barrel exports for the onboarding flow (Task 14 + Task 47-49).
 *
 * PRIMARY export — `MultiPageWizard` (Task 47-49) is the full-screen
 * state-driven 6-page onboarding experience. Consumed by
 * `src/app/page.tsx` when the user has no trust yet
 * (`trustState.kind === "none"`).
 *
 * SHARED exports — `AssetSelect` + `VenueKindSelect` from
 * `asset-selects.tsx` are re-exported because the Side 5 page-assets
 * component and the "Add funds" panel re-use them (no need to duplicate
 * the universe list or venue-kind metadata).
 */

// PRIMARY (Task 47-49) — full-screen multi-page onboarding.
export { MultiPageWizard } from "./multi-page-wizard";
export type { MultiPageWizardProps } from "./multi-page-wizard";

export { SuccessOverlay } from "./success-overlay";
export type { SuccessOverlayProps } from "./success-overlay";

export { ProgressIndicator } from "./progress-indicator";
export type { ProgressIndicatorProps } from "./progress-indicator";

export { PageTrustDetails } from "./page-trust-details";
export type { PageTrustDetailsProps } from "./page-trust-details";

export { PageTrusteeInfo } from "./page-trustee-info";
export type { PageTrusteeInfoProps } from "./page-trustee-info";

export { PageBeneficiaries } from "./page-beneficiaries";
export type { PageBeneficiariesProps } from "./page-beneficiaries";

export { PageWallets } from "./page-wallets";
export type { PageWalletsProps } from "./page-wallets";

export { PageAssets } from "./page-assets";
export type { PageAssetsProps } from "./page-assets";

export { PageReview } from "./page-review";
export type { PageReviewProps } from "./page-review";

// SHARED — `AssetSelect` + `VenueKindSelect` from asset-selects.
// Re-exported so page-assets (Side 5) and the "Add funds" panel can
// reuse them without duplicating the universe list + venue-kind metadata.
export { AssetSelect } from "./asset-selects";
export type { AssetSelectProps } from "./asset-selects";
export { VenueKindSelect } from "./asset-selects";
export type { VenueKindSelectProps } from "./asset-selects";

// Shared types + helpers — exported so callers can pre-fill the
// wizard (Task 47-49 pre-fills trusteeName from session.user.name).
export {
  ONBOARDING_UNIVERSE,
  VENUE_KIND_META,
  SLEEVE_META,
  MULTI_PAGE_STEPS,
  TRUST_TYPE_OPTIONS,
  BOOK_CURRENCY_OPTIONS,
  REPORTING_LEVEL_OPTIONS,
  DEFI_POSITION_TYPE_OPTIONS,
  previewSleeveForAsset,
  previewPortfolio,
  buildPreviewOpinion,
  isValidTrustName,
  formatNavShort,
  makeRowId,
  makeEmptyBeneficiary,
  makeEmptyPositionV2,
  makeInitialWizardForm,
  isBeneficiaryEmpty,
  isBeneficiaryComplete,
  isBeneficiariesValid,
  filterCompleteBeneficiaries,
  isPositionV2Complete,
  isPositionsValidV2,
  filterCompletePositionsV2,
  positionsV2ToInput,
  beneficiariesToInput,
} from "./types";
export type {
  UniverseAsset,
  VenueKind,
  WizardPosition,
  WizardStep,
  MultiPageStep,
  TrustType,
  BookCurrency,
  DeFiPositionType,
  ReportingLevel,
  Beneficiary,
  WizardPositionV2,
  WizardForm,
  PreviewAssetContribution,
  PreviewSleeveAggregate,
  PortfolioPreview,
} from "./types";
