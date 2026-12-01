"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { cancelBooking, setSlotBlocked, createPass, deletePass, saveBookingNote } from "@/lib/wall";
import { saveLockSettings } from "@/lib/lock";
import { sendBookingCancelledEmails } from "@/lib/wall-mailer";

async function run(fn, paths = ["/admin/scianka"]) {
  await requireAdmin();
  try {
    const result = await fn();
    paths.forEach((p) => revalidatePath(p));
    return { error: null, saved: true, ...result };
  } catch (err) {
    return { error: err.message };
  }
}

export async function adminCancelBookingAction(prevState, formData) {
  return run(async () => {
    const booking = await cancelBooking(String(formData.get("id")), { byAdmin: true });
    await sendBookingCancelledEmails(booking);
  });
}

export async function saveBookingNoteAction(prevState, formData) {
  return run(() => saveBookingNote(String(formData.get("id")), formData.get("adminNote")));
}

export async function setSlotBlockedAction(prevState, formData) {
  const block = formData.get("block") === "1";
  return run(() =>
    setSlotBlocked(String(formData.get("date")), String(formData.get("slotId")), block ? String(formData.get("reason") || "") : null)
  );
}

export async function saveLockSettingsAction(prevState, formData) {
  return run(() =>
    saveLockSettings({ lockCode: formData.get("lockCode"), lockInstructions: formData.get("lockInstructions") })
  );
}

export async function createPassAction(prevState, formData) {
  return run(
    () =>
      createPass({
        name: formData.get("name"),
        email: formData.get("email"),
        validUntil: formData.get("validUntil"),
        note: formData.get("note"),
      }).then(() => ({ created: Date.now() })),
    ["/admin/scianka/karnety"]
  );
}

export async function deletePassAction(prevState, formData) {
  return run(() => deletePass(String(formData.get("id"))), ["/admin/scianka/karnety"]);
}
