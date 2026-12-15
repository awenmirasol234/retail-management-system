import { FormActions } from "./FormActions.jsx";
import { Modal } from "./Modal.jsx";

export function InventoryDeleteModal(props) {
  const product = props.product;
  if (!product) {
    return null;
  }
  const deleteProductName = product.product_name;

  return (
  <Modal
    open={true}
    onClose={props.onClose}
    title="Remove Product"
    size="sm"
  >
    <div className="space-y-4">
      <p className="text-sm text-[#777777]">
        Are you sure you want to remove{" "}
        <span className="font-semibold text-[#171717]">{deleteProductName}</span>? This
        product will be archived and will no longer appear on the POS screen.
      </p>
      <FormActions
        onCancel={props.onClose}
        confirmType="button"
        confirmVariant="danger"
        confirmLabel="Remove Product"
        onConfirm={function confirm() {
          props.onConfirm(product);
        }}
      />
    </div>
  </Modal>

  
  );
}
