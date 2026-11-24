import React from "react";
import { StepTracker } from "../../components";

interface JourneyStepperProps {
  currentStep: 1 | 2 | 3 | 4;
  completedUpTo?: number;
  campaignId?: string;
}

export const JourneyStepper: React.FC<JourneyStepperProps> = ({
  currentStep,
  completedUpTo,
  campaignId
}) => {
  const doneMax = completedUpTo ?? currentStep - 1;
  const basePath = campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : null;

  const statusFor = (stepNum: 1 | 2 | 3 | 4): "complete" | "current" | "pending" => {
    if (stepNum <= doneMax) return "complete";
    if (stepNum === currentStep) return "current";
    return "pending";
  };

  return (
    <StepTracker
      ariaLabel="4-step Google Play closed testing journey"
      steps={[
        {
          id: "add-app",
          label: "1. Add App",
          status: statusFor(1),
          href: stepNumHref(1, basePath)
        },
        {
          id: "plan-promo",
          label: "2. Choose Plan or 100% Promo",
          status: statusFor(2),
          href: stepNumHref(2, basePath)
        },
        {
          id: "setup-test",
          label: "3. Complete Play Setup & 14-Day Test",
          status: statusFor(3),
          href: stepNumHref(3, basePath)
        },
        {
          id: "production",
          label: "4. Production Access",
          status: statusFor(4),
          href: stepNumHref(4, basePath)
        }
      ]}
    />
  );
};

function stepNumHref(step: 1 | 2 | 3 | 4, basePath: string | null): string | undefined {
  if (!basePath) {
    return step === 1 ? "/app/new" : undefined;
  }
  if (step === 2) return `${basePath}/plan`;
  if (step === 3) return `${basePath}/setup`;
  if (step === 4) return `${basePath}/production`;
  return undefined;
}
