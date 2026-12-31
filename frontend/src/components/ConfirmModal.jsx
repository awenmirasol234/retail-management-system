import { FormActions } from "./FormActions.jsx";
import { Modal } from "./Modal.jsx";

export function ConfirmModal(props) {
  if (!props.open) {
    return null;
  }

  let confirmLabel = "Confirm";
  if (props.confirmLabel) {
    confirmLabel = props.confirmLabel;
  }

  let cancelLabel = "Cancel";
  if (props.cancelLabel) {
    cancelLabel = props.cancelLabel;
  }

  let confirmVariant = "danger";
  if (props.confirmVariant) {
    confirmVariant = props.confirmVariant;
  }

  let size = "sm";
  if (props.size) {
    size = props.size;
  }

  let detailsElement = null;
  if (props.details) {
    detailsElement = (
      <div className="rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] px-3.5 py-2.5 text-xs text-[#777777]">
        {props.details}
      </div>
    );
  }

  return (
    <Modal
      open={true}
      onClose={props.onCancel}
      dismissDisabled={Boolean(props.submitting)}
      title={props.title}
      size={size}
    >
      <div className="space-y-4">
        <p className="text-sm text-[#777777] leading-relaxed">{props.message}</p>
        {detailsElement}
        <FormActions
          onCancel={props.onCancel}
          cancelLabel={cancelLabel}
          confirmType="button"
          confirmVariant={confirmVariant}
          confirmLabel={confirmLabel}
          onConfirm={props.onConfirm}
          submitting={props.submitting}
          disabled={props.disabled}
        />
      </div>
    </Modal>
  );
}
