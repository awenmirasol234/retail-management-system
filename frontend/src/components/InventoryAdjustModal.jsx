import { formatQuantityWithUnit } from "../format.js";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { FormActions } from "./FormActions.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";
import { Select } from "./Select.jsx";

export function InventoryAdjustModal(props) {
  const product = props.product;
  if (!product) {
    return null;
  }

  const title = "Adjust Stock — " + product.product_name;
  const currentStock = Number(product.current_stock || 0);
  const parsedQty = Number(props.qty);

  let qtyHelper = "Current stock: " + formatQuantityWithUnit(currentStock, product.base_unit);
  if (props.adjustType === "ADJUSTMENT") {
    qtyHelper = qtyHelper + " · Use a negative number to subtract or positive to add.";
  } else {
    qtyHelper = qtyHelper + " · Enter the quantity to remove from stock.";
  }

  let previewElement = null;
  if (props.qty !== "" && Number.isFinite(parsedQty) && parsedQty !== 0) {
    let delta = parsedQty;
    if (props.adjustType === "DAMAGED" || props.adjustType === "EXPIRED") {
      delta = -Math.abs(parsedQty);
    }
    const resultingStock = Math.round((currentStock + delta) * 10000) / 10000;
    let previewTone = "text-[#171717]";
    if (resultingStock < 0) {
      previewTone = "text-rose-600";
    }
    previewElement = (
      <div className="flex items-center justify-between rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] px-3.5 py-2.5 text-xs">
        <span className="text-[#777777]">New Stock After Adjustment</span>
        <span className={"font-mono font-semibold " + previewTone}>
          {formatQuantityWithUnit(currentStock, product.base_unit) +
            " → " +
            formatQuantityWithUnit(resultingStock, product.base_unit)}
        </span>
      </div>
    );
  }

  return (
    <Modal
      open={true}
      onClose={props.onClose}
      dismissDisabled={props.saving}
      title={title}
      size="md"
    >
      <form onSubmit={props.onSubmit} className="space-y-4 sm:space-y-5">
        <ErrorBanner message={props.errorMessage} />
        <Select
          label="Adjustment Reason"
          value={props.adjustType}
          onChange={function onTypeChange(event) {
            props.onAdjustTypeChange(event.target.value);
          }}
        >
          <option value="DAMAGED">Damaged (Remove from stock)</option>
          <option value="EXPIRED">Expired (Remove from stock)</option>
          <option value="ADJUSTMENT">Stock Count Correction (+/-)</option>
        </Select>

        <Input
          label="Quantity"
          type="number"
          step="0.0001"
          value={props.qty}
          onChange={function onQtyChange(event) {
            props.onQtyChange(event.target.value);
          }}
          helper={qtyHelper}
          required={true}
        />

        {previewElement}

        <Input
          label="Remarks / Notes"
          value={props.remarks}
          onChange={function onRemarksChange(event) {
            props.onRemarksChange(event.target.value);
          }}
          placeholder="e.g. Broken bottle, physical count correction"
          required={true}
        />

        <FormActions
          onCancel={props.onClose}
          confirmLabel="Save Adjustment"
          confirmVariant="danger"
          submitting={props.saving}
          disabled={props.saving}
          cancelDisabled={props.saving}
        />
      </form>
    </Modal>
  );
}
