import { Button } from "./Button.jsx";

export function FormActions(props) {
  let confirmType = "submit";
  if (props.confirmType) {
    confirmType = props.confirmType;
  }

  let confirmVariant = "primary";
  if (props.confirmVariant) {
    confirmVariant = props.confirmVariant;
  }

  let containerClass = "flex justify-end gap-3 pt-2";
  if (props.className) {
    containerClass = "flex justify-end gap-3 " + props.className;
  }

  let cancelLabel = "Cancel";
  if (props.cancelLabel) {
    cancelLabel = props.cancelLabel;
  }

  const isSubmitting = Boolean(props.submitting);

  return (
    <div className={containerClass}>
      <Button
        variant="secondary"
        onClick={props.onCancel}
        disabled={props.cancelDisabled || isSubmitting}
      >
        {cancelLabel}
      </Button>
      <Button
        type={confirmType}
        variant={confirmVariant}
        onClick={props.onConfirm}
        loading={isSubmitting}
        disabled={props.disabled || isSubmitting}
      >
        {props.confirmLabel}
      </Button>
    </div>
  );
}
