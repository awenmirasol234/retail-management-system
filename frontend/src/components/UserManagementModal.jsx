import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import {
  createUser,
  listUsers,
  updateUser
} from "../api.js";
import { Badge } from "./Badge.jsx";
import { Button } from "./Button.jsx";
import { ConfirmModal } from "./ConfirmModal.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { Input } from "./Input.jsx";
import { Modal } from "./Modal.jsx";
import { Select } from "./Select.jsx";

export function UserManagementModal(props) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  const [newUsername, setNewUsername] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState("CASHIER");
  const [newPin, setNewPin] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDeactivateUser, setConfirmDeactivateUser] = useState(null);
  const [togglingUser, setTogglingUser] = useState(false);

  async function loadUsers() {
    if (!props.open) {
      return;
    }
    setLoading(true);
    setErrorBanner("");
    try {
      const data = await listUsers();
      setUsers(data);
    } catch (error) {
      setErrorBanner(error.message || "Failed to load staff list");
    } finally {
      setLoading(false);
    }
  }

  useEffect(
    function init() {
      if (props.open) {
        loadUsers();
        setShowAddForm(false);
      }
    },
    [props.open]
  );

  async function handleCreateUser(e) {
    if (e) {
      e.preventDefault();
    }
    const trimmedUsername = newUsername.trim();
    const trimmedFullName = newFullName.trim();
    if (!trimmedUsername) {
      setErrorBanner("Staff username is required");
      return;
    }
    if (!trimmedFullName) {
      setErrorBanner("Staff full name is required");
      return;
    }
    if (!newPin || newPin.length < 4 || newPin.length > 8) {
      setErrorBanner("PIN must be 4 to 8 digits");
      return;
    }

    setCreating(true);
    setErrorBanner("");

    try {
      await createUser({
        username: trimmedUsername,
        full_name: trimmedFullName,
        role: newRole,
        pin: newPin
      });
      setNewUsername("");
      setNewFullName("");
      setNewPin("");
      setShowAddForm(false);
      await loadUsers();
    } catch (error) {
      setErrorBanner(error.message || "Failed to create staff member");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user) {
    if (togglingUser) {
      return;
    }
    setTogglingUser(true);
    setErrorBanner("");
    try {
      await updateUser(user.user_id, {
        is_active: !user.is_active
      });
      setConfirmDeactivateUser(null);
      await loadUsers();
    } catch (error) {
      setErrorBanner(error.message || "Failed to update staff member");
    } finally {
      setTogglingUser(false);
    }
  }

  let errorElement = null;
  if (errorBanner) {
    errorElement = <ErrorBanner message={errorBanner} />;
  }

  let addCashierButton = null;
  if (!showAddForm) {
    addCashierButton = (
      <Button
        type="button"
        variant="primary"
        size="sm"
        onClick={function () {
          setShowAddForm(true);
        }}
        className="gap-1.5"
      >
        <Plus className="h-3.5 w-3.5" />
        Add Cashier
      </Button>
    );
  }

  let addFormElement = null;
  if (showAddForm) {
    let saveButtonText = "Save staff member";
    if (creating) {
      saveButtonText = "Creating...";
    }

    addFormElement = (
      <form
        onSubmit={handleCreateUser}
        className="rounded-xl border border-[#E9E9E9] bg-[#EEEEED]/40 p-4 space-y-3"
      >
        <div className="text-sm font-semibold text-[#171717]">Add staff member</div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Username"
            value={newUsername}
            onChange={function (e) {
              setNewUsername(e.target.value);
            }}
            placeholder="e.g. cashier1"
            required={true}
          />

          <Input
            label="Full Name"
            value={newFullName}
            onChange={function (e) {
              setNewFullName(e.target.value);
            }}
            placeholder="e.g. Juan dela Cruz"
            required={true}
          />

          <Select
            label="Role"
            value={newRole}
            onChange={function (e) {
              setNewRole(e.target.value);
            }}
          >
            <option value="CASHIER">Cashier</option>
            <option value="OWNER">Owner</option>
          </Select>

          <Input
            label="PIN (4–8 digits)"
            type="password"
            inputMode="numeric"
            maxLength={8}
            mono={true}
            value={newPin}
            onChange={function (e) {
              setNewPin(e.target.value.replace(/\D/g, ""));
            }}
            placeholder="••••"
            required={true}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={function () {
              setShowAddForm(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={creating} disabled={creating}>
            {saveButtonText}
          </Button>
        </div>
      </form>
    );
  }

  let staffListContent = null;
  if (loading) {
    staffListContent = (
      <div className="p-6 text-center text-xs text-[#777777]">Loading staff accounts...</div>
    );
  } else if (users.length === 0) {
    staffListContent = (
      <div className="p-6 text-center text-xs text-[#777777]">No staff members found.</div>
    );
  } else {
    staffListContent = users.map(function renderUserRow(user) {
      const isSelf = props.currentUser && props.currentUser.user_id === user.user_id;
      let activeTone = "red";
      let activeLabel = "Inactive";
      let toggleLabel = "Activate";
      if (user.is_active) {
        activeTone = "green";
        activeLabel = "Active";
        toggleLabel = "Deactivate";
      }

      let youBadge = null;
      if (isSelf) {
        youBadge = (
          <span className="text-3xs bg-[#EEEEED] text-[#171717] px-1.5 py-0.5 rounded-md font-medium border border-[#E9E9E9]">
            You
          </span>
        );
      }

      let toggleButton = null;
      if (!isSelf) {
        toggleButton = (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={togglingUser}
            onClick={function () {
              if (user.is_active) {
                setConfirmDeactivateUser(user);
              } else {
                handleToggleActive(user);
              }
            }}
          >
            {toggleLabel}
          </Button>
        );
      }

      return (
        <div
          key={user.user_id}
          className="flex flex-col gap-2.5 p-3 hover:bg-[#EEEEED]/50 transition-colors sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEEEED] text-xs font-bold text-[#171717]">
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#171717]">
                  {user.full_name}
                </span>
                {youBadge}
              </div>
              <div className="text-2xs text-[#777777]">@{user.username}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pl-11 sm:shrink-0 sm:pl-0">
            <span className="text-2xs font-medium capitalize text-[#777777]">
              {user.role.toLowerCase()}
            </span>
            <Badge tone={activeTone} className="px-2 py-0.5 text-2xs">
              {activeLabel}
            </Badge>
            {toggleButton}
          </div>
        </div>
      );
    });
  }

  let confirmDeactivateMessage = "";
  if (confirmDeactivateUser) {
    confirmDeactivateMessage =
      "Deactivate " +
      confirmDeactivateUser.full_name +
      " (@" +
      confirmDeactivateUser.username +
      ")? They will no longer be able to sign in until reactivated.";
  }

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      title="Staff & User Management"
      size="lg"
    >
      <div className="space-y-3">
        {errorElement}

        <div className="flex justify-end">
          {addCashierButton}
        </div>

        {addFormElement}

        {/* Staff List */}
        <div className="divide-y divide-[#E9E9E9] rounded-xl border border-[#E9E9E9] bg-white overflow-hidden">
          {staffListContent}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(confirmDeactivateUser)}
        onCancel={function cancelDeactivate() {
          if (!togglingUser) {
            setConfirmDeactivateUser(null);
          }
        }}
        title="Deactivate Staff Account"
        message={confirmDeactivateMessage}
        confirmLabel="Deactivate Account"
        confirmVariant="danger"
        submitting={togglingUser}
        onConfirm={function confirmDeactivate() {
          if (confirmDeactivateUser) {
            handleToggleActive(confirmDeactivateUser);
          }
        }}
      />
    </Modal>
  );
}
