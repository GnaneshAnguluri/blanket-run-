import React from "react";
import { type Person, type State, userSiteIds } from "../../packages/shared";
import type { SubmitFn } from "./AdminViews";
import { StatusBadge, roleLabel, siteNames, values } from "./Shared";

export function ProfileView({
  s,
  person,
  busy,
  submit,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
}) {
  const myProfile = s.profiles.find((x) => x.id === person.id);
  const myUser = s.users.find((u) => u.id === person.id);
  const assigned = userSiteIds(person);

  return (
    <div className="grid two">
      <article>
        <h2>Account details</h2>
        <small className="mt-4">
          Role, workspace scope, account status, and site assignments are managed by your administrator.
        </small>
        <div className="meta-grid mt-12">
          <div>
            <small>Username</small>
            <b>{person.id}</b>
          </div>
          <div>
            <small>Email</small>
            <b>{person.email || myUser?.email || "-"}</b>
          </div>
          <div>
            <small>Role</small>
            <div className="mt-4">
              <StatusBadge
                label={roleLabel[person.role] || person.role}
                tone={person.role}
              />
            </div>
          </div>
          <div>
            <small>Account status</small>
            <div className="mt-4">
              <StatusBadge label={person.status ?? myUser?.status ?? "active"} />
            </div>
          </div>
          <div>
            <small>Workspace scope</small>
            <b>{person.scope}</b>
          </div>
          <div>
            <small>Assigned sites</small>
            <b>
              {person.role === "point_manager" || person.role === "shelter_staff"
                ? siteNames(s.sites, assigned)
                : "Org-wide / None"}
            </b>
          </div>
        </div>
      </article>

      <article>
        <h2>Edit my profile</h2>
        <form
          className="mt-12"
          onSubmit={(e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            submit("profile_update", {
              displayName: String(f.displayName || "").trim(),
              phone: String(f.phone || "").trim(),
              notes: String(f.notes || "").trim(),
            });
          }}
        >
          <label>
            Display name
            <input
              name="displayName"
              defaultValue={
                myProfile?.displayName ||
                person.displayName ||
                myUser?.displayName ||
                person.id
              }
              maxLength={80}
              required
            />
          </label>
          <label>
            Phone
            <input
              name="phone"
              defaultValue={myProfile?.phone || myUser?.phone || ""}
              maxLength={40}
              placeholder="Optional contact number"
            />
          </label>
          <label>
            Notes
            <textarea
              name="notes"
              rows={3}
              defaultValue={myProfile?.notes || ""}
              maxLength={500}
              placeholder="Availability, vehicle notes, or languages"
            />
          </label>
          <button className="primary" disabled={busy}>
            Save profile
          </button>
        </form>
      </article>
    </div>
  );
}
