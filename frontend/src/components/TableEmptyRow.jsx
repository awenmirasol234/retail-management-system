import { EmptyState } from "./EmptyState.jsx";

export function TableEmptyRow(props) {
  return (
    <tr>
      <td colSpan={props.colSpan} className="px-5">
        <EmptyState
          message={props.message}
          description={props.description}
          padding={props.padding}
          action={props.action}
          secondaryAction={props.secondaryAction}
        />
      </td>
    </tr>
  );
}
