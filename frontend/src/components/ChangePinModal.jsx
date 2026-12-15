import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";

export function ChangePinModal(props) {
  const pinError = props.pinError;
  const setPinError = props.onPinErrorChange;
  const currentPin = props.currentPin;
  const setCurrentPin = props.onCurrentPinChange;
  const newPin = props.newPin;
  const setNewPin = props.onNewPinChange;
  const confirmPin = props.confirmPin;
  const setConfirmPin = props.onConfirmPinChange;
  const changingPin = props.changingPin;

  let pinErrorBanner = null;
  if (pinError) {
    pinErrorBanner = (
      <ErrorBanner
        message={pinError}
        onDismiss={function () {
          setPinError("");
        }}
      />
    );
  }

  let updatePinLabel = "Update PIN";
  if (changingPin) {
    updatePinLabel = "Updating...";
  }

  return (
<Modal
  open={props.open}
  onClose={props.onClose}
  title="Change PIN"
  size="sm"
>
  <form onSubmit={props.onSubmit} className="space-y-4">
    {pinErrorBanner}

    <Input
      label="Current PIN"
      type="password"
      inputMode="numeric"
      maxLength={8}
      autoComplete="current-password"
      placeholder="Enter current PIN"
      value={currentPin}
      onChange={function (e) {
        setPinError("");
        setCurrentPin(e.target.value.replace(/\D/g, ""));
      }}
      disabled={changingPin}
      required
    />

    <Input
      label="New PIN (4-8 digits)"
      type="password"
      inputMode="numeric"
      maxLength={8}
      autoComplete="new-password"
      placeholder="Enter new PIN"
      value={newPin}
      onChange={function (e) {
        setPinError("");
        setNewPin(e.target.value.replace(/\D/g, ""));
      }}
      disabled={changingPin}
      required
    />

    <Input
      label="Confirm New PIN"
      type="password"
      inputMode="numeric"
      maxLength={8}
      autoComplete="new-password"
      placeholder="Re-enter new PIN"
      value={confirmPin}
      onChange={function (e) {
        setPinError("");
        setConfirmPin(e.target.value.replace(/\D/g, ""));
      }}
      disabled={changingPin}
      required
    />

    <FormActions
      onCancel={props.onClose}
      confirmLabel={updatePinLabel}
      submitting={changingPin}
    />
  </form>
</Modal>
  );
}
