export function FilterToolbar(props) {
  let toolbarClass =
    "mb-4 flex flex-col gap-3 md:flex-row md:flex-nowrap md:items-center md:justify-between";
  if (props.className) {
    toolbarClass = toolbarClass + " " + props.className;
  }

  return (
    <div className={toolbarClass}>
      <div className="flex min-w-0 flex-1">{props.search}</div>
      <div className="flex flex-wrap gap-1.5 sm:gap-2 md:shrink-0 md:flex-nowrap">
        {props.children}
      </div>
    </div>
  );
}
