export function PageLayout(props) {
  let overflowClass = "overflow-hidden";
  if (props.scroll === "mobile") {
    overflowClass = "overflow-y-auto md:overflow-hidden";
  } else if (props.scroll) {
    overflowClass = "overflow-y-auto";
  }

  let innerClass = "mx-auto flex w-full max-w-[1520px] flex-1 flex-col min-h-0";
  if (props.scroll === true) {
    innerClass = "mx-auto flex w-full max-w-[1520px] flex-col";
  } else if (props.scroll === "mobile") {
    innerClass = "mx-auto flex w-full max-w-[1520px] flex-1 flex-col md:min-h-0";
  }

  return (
    <div
      className={
        "flex h-full flex-1 flex-col " +
        overflowClass +
        " bg-[#F5F5F4] p-4 sm:p-6 lg:p-7"
      }
    >
      <div className={innerClass}>{props.children}</div>
    </div>
  );
}
