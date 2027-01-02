export function FilterToolbar(props) {
  let toolbarClass =
    "mb-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between xl:flex-nowrap";
  if (props.className) {
    toolbarClass = toolbarClass + " " + props.className;
  }

  return (
    <div className={toolbarClass}>
      <div className="flex min-w-0 flex-1">{props.search}</div>
      <div className="flex flex-wrap gap-1.5 sm:gap-2 lg:shrink-0 xl:flex-nowrap">
        {props.children}
      </div>
    </div>
  );
}
