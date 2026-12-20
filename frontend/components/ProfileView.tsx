import React, { useEffect, useRef, useState } from "react";
import { type Person, type State, userSiteIds } from "../../packages/shared";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { StatusBadge, siteNames } from "./Shared";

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
  const { t, roleName, statusName } = useI18n();
  const myProfile = (s.profiles ?? []).find((x) => x.id === person.id);
  const myUser = (s.users ?? []).find((u) => u.id === person.id);
  const assigned = userSiteIds(person);
  const acctStatus = person.status ?? myUser?.status ?? "active";
  const serverDisplayName =
    myProfile?.displayName || person.displayName || myUser?.displayName || person.id;
  const serverPhone = myProfile?.phone ?? myUser?.phone ?? "";
  const serverNotes = myProfile?.notes ?? "";
  const hasPhoneField = myProfile ? "phone" in myProfile : myUser ? "phone" in myUser : false;
  const hasNotesField = myProfile ? "notes" in myProfile : false;

  const [displayName, setDisplayName] = useState(serverDisplayName);
  const [phone, setPhone] = useState(serverPhone);
  const [notes, setNotes] = useState(serverNotes);
  const [formError, setFormError] = useState("");
  const dirtyRef = useRef(false);
  const prevPersonRef = useRef(person.id);

  useEffect(() => {
    if (prevPersonRef.current !== person.id) {
      prevPersonRef.current = person.id;
      dirtyRef.current = false;
    }
    if (!dirtyRef.current) {
      setDisplayName(serverDisplayName);
      setPhone(serverPhone);
      setNotes(serverNotes);
    }
  }, [person.id, myProfile?.updatedAt, myUser?.updatedAt, serverDisplayName, serverPhone, serverNotes]);

  return (
    <div className="grid two">
      <article>
        <h2>{t("Account details", "खाता विवरण")}</h2>
        <small className="mt-4">
          {t(
            "Role, workspace scope, account status, and site assignments are managed by your administrator.",
            "भूमिका, कार्यक्षेत्र, खाता स्थिति और स्थल आवंटन आपके प्रशासक द्वारा प्रबंधित किए जाते हैं।",
          )}
        </small>
        <div className="meta-grid mt-12">
          <div>
            <small>{t("Username", "उपयोगकर्ता नाम")}</small>
            <b>{person.id}</b>
          </div>
          <div>
            <small>{t("Email", "ईमेल")}</small>
            <b>{person.email || myUser?.email || "-"}</b>
          </div>
          <div>
            <small>{t("Role", "भूमिका")}</small>
            <div className="mt-4">
              <StatusBadge
                label={roleName(person.role)}
                tone={person.role}
              />
            </div>
          </div>
          <div>
            <small>{t("Account status", "खाता स्थिति")}</small>
            <div className="mt-4">
              <StatusBadge label={statusName(acctStatus)} tone={acctStatus} />
            </div>
          </div>
          <div>
            <small>{t("Workspace scope", "कार्यक्षेत्र")}</small>
            <b>{person.scope}</b>
          </div>
          <div>
            <small>{t("Assigned sites", "निर्दिष्ट स्थल")}</small>
            <b>
              {person.role === "point_manager" || person.role === "shelter_staff"
                ? siteNames(s.sites ?? [], assigned)
                : t("Org-wide / None", "संगठन-व्यापी / कोई नहीं")}
            </b>
          </div>
        </div>
      </article>

      <article>
        <h2>{t("Edit my profile", "अपनी प्रोफ़ाइल संपादित करें")}</h2>
        <form
          className="mt-12"
          onSubmit={async (e) => {
            e.preventDefault();
            const trimmedName = displayName.trim();
            if (!trimmedName) {
              setFormError(t("Display name cannot be blank.", "प्रदर्शित नाम खाली नहीं हो सकता।"));
              return;
            }
            setFormError("");
            const trimmedPhone = phone.trim();
            const trimmedNotes = notes.trim();
            const payload: Record<string, unknown> = { displayName: trimmedName };
            if (hasPhoneField || trimmedPhone) payload.phone = trimmedPhone;
            if (hasNotesField || trimmedNotes) payload.notes = trimmedNotes;
            const ok = await submit("profile_update", payload);
            if (ok) dirtyRef.current = false;
          }}
        >
          {formError && <div className="warning" role="alert">{formError}</div>}
          <label>
            {t("Display name", "प्रदर्शित नाम")}
            <input
              name="displayName"
              value={displayName}
              onChange={(e) => {
                dirtyRef.current = true;
                setDisplayName(e.target.value);
                if (formError) setFormError("");
              }}
              maxLength={80}
              required
            />
          </label>
          <label>
            {t("Phone", "फ़ोन")}
            <input
              name="phone"
              value={phone}
              onChange={(e) => {
                dirtyRef.current = true;
                setPhone(e.target.value);
              }}
              maxLength={40}
              placeholder={t("Optional contact number", "वैकल्पिक संपर्क नंबर")}
            />
          </label>
          <label>
            {t("Notes", "टिप्पणी")}
            <textarea
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => {
                dirtyRef.current = true;
                setNotes(e.target.value);
              }}
              maxLength={500}
              placeholder={t("Availability, vehicle notes, or languages", "उपलब्धता, वाहन विवरण या भाषाएँ")}
            />
          </label>
          <button className="primary" disabled={busy}>
            {t("Save profile", "प्रोफ़ाइल सहेजें")}
          </button>
        </form>
      </article>
    </div>
  );
}
