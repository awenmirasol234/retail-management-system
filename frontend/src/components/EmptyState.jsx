import { Button } from "./Button.jsx";

function getPaddingClass(padding) {
  if (padding === "sm") {
    return "py-10";
  }
  if (padding === "md") {
    return "py-12";
  }
  if (padding === "lg") {
    return "py-16";
  }
  return "py-14";
}

function getToneClass(tone) {
  if (tone === "faint") {
    return "text-[#777777]/70";
  }
  return "text-[#777777]";
}

export function EmptyState(props) {
  let descriptionElement = null;
  if (props.description) {
    descriptionElement = (
      <p className="mx-auto mt-1 max-w-md text-xs text-[#777777]">
        {props.description}
      </p>
    );
  }

  let primaryButton = null;
  if (props.action && props.action.label && typeof props.action.onClick === "function") {
    let primaryVariant = "primary";
    if (props.action.variant) {
      primaryVariant = props.action.variant;
    }
    primaryButton = (
      <Button
        type="button"
        variant={primaryVariant}
        size="sm"
        onClick={props.action.onClick}
      >
        {props.action.label}
      </Button>
    );
  }

  let secondaryButton = null;
  if (
    props.secondaryAction &&
    props.secondaryAction.label &&
    typeof props.secondaryAction.onClick === "function"
  ) {
    let secondaryVariant = "secondary";
    if (props.secondaryAction.variant) {
      secondaryVariant = props.secondaryAction.variant;
    }
    secondaryButton = (
      <Button
        type="button"
        variant={secondaryVariant}
        size="sm"
        onClick={props.secondaryAction.onClick}
      >
        {props.secondaryAction.label}
      </Button>
    );
  }

  let actionsElement = null;
  if (primaryButton || secondaryButton) {
    actionsElement = (
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {primaryButton}
        {secondaryButton}
      </div>
    );
  }

  return (
    <div
      className={
        "px-4 text-center text-sm " +
        getPaddingClass(props.padding) +
        " " +
        getToneClass(props.tone)
      }
    >
      <div>{props.message}</div>
      {descriptionElement}
      {actionsElement}
    </div>
  );
}
