import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";

export function InventoryCategoryModal(props) {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      dismissDisabled={Boolean(props.saving)}
      title="Add Category"
      size="sm"
    >
      <form onSubmit={props.onSubmit} className="space-y-5">
        <ErrorBanner message={props.errorMessage} />
        <Input
          label="Category Name"
          value={props.name}
          onChange={function onChange(event) {
            props.onNameChange(event.target.value);
          }}
          placeholder="e.g. Beverages"
          required={true}
        />
        <FormActions
          onCancel={props.onClose}
          confirmLabel="Save Category"
          submitting={props.saving}
          disabled={props.saving}
          className="pt-1"
        />
      </form>
    </Modal>
  );
}
