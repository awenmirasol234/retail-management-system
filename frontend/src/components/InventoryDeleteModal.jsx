import { ConfirmModal } from "./ConfirmModal.jsx";

export function InventoryDeleteModal(props) {
  const product = props.product;
  if (!product) {
    return null;
  }

  return (
    <ConfirmModal
      open={true}
      onCancel={props.onClose}
      title="Remove Product"
      message={
        "Are you sure you want to remove " +
        product.product_name +
        "? This product will be archived and will no longer appear on the POS screen."
      }
      confirmLabel="Remove Product"
      confirmVariant="danger"
      onConfirm={function confirm() {
        props.onConfirm(product);
      }}
    />
  );
}
