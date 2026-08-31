"use client";

import Modal from "@/components/modal";
import InlineAddressForm from "@/components/inline-address-form";
import type { CustomerAddress } from "@/lib/customer-api";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (address: CustomerAddress) => void;
  accountPhone?: string | null;
  makeDefault?: boolean;
  /** When set, form edits this address. */
  initial?: CustomerAddress | null;
  title?: string;
};

/** Shared add/edit address overlay for checkout + account. */
export default function AddressFormModal({
  open,
  onClose,
  onSaved,
  accountPhone,
  makeDefault = false,
  initial = null,
  title,
}: Props) {
  const heading =
    title || (initial?.id ? "Edit address" : "Add address");

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="address-form-title"
      panelClassName="!max-w-lg"
    >
      <div className="flex max-h-[min(92dvh,720px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/10 px-5 py-4">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
              Delivery
            </p>
            <h2
              id="address-form-title"
              className="mt-1 font-serif text-2xl text-ink"
            >
              {heading}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center text-2xl leading-none text-ink/45 transition hover:text-ink"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {open ? (
            <InlineAddressForm
              key={initial?.id || "new"}
              variant="plain"
              initial={initial || undefined}
              accountPhone={accountPhone}
              makeDefault={makeDefault}
              submitLabel={initial?.id ? "Save address" : "Save and use"}
              onSaved={(a) => {
                onSaved(a);
                onClose();
              }}
              onCancel={onClose}
            />
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
