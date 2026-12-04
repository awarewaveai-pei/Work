// 「傳回」slots for Banner (R0-PLAN 2026-11-05-photocraft-pro §6 C8.3). Pure so the slot-alive checks are unit-tested.
import type { PicArea } from "./banner-design";
import { backgroundFields, pinInherited, type State } from "./banner-state";

export const BANNER_RETURN_TOOL = "banner";

type BannerImageFields = {
  productOrig: string | null; productImage: string | null; bgImage: string | null; saved: boolean;
  bgImageHasProduct: boolean; bgProductArea?: PicArea | null; bgCanvasEdited?: boolean; bgImgScale?: number; bgImgX?: number; bgImgY?: number;
};

/**
 * The state with the edited image in its slot, or null when the slot is empty now (removed / undone) -> the editor saves to
 * My Designs. "product": both productImage and productOrig (the edit is the new original; 去背 starts from it).
 * "bg": bgImage through backgroundFields (placement back to centred cover); bgMode and bgImageHasProduct stay, the
 * product area is dropped (the edit may have moved or cropped the product: where it is now is unknown) -> the layout
 * reserves productPos and, with the product baked in, bgCanvasEdited asks the user to check (until a new background).
 * R4-G: the edit belongs to the size it was made on. The main size's: every size inheriting its background keeps what it
 * shows (pinInherited); a size being tweaked holds the edit in the live state, stored in its own override on leaving.
 */
// the page passes the whole design; the unit tests pass the image fields alone (no sizes to pin)
const isDesign = (s: BannerImageFields): s is BannerImageFields & State => "sizeOverrides" in s;

export function applyBannerCanvasReturn<S extends BannerImageFields>(s: S, slot: string, image: string): S | null {
  if (slot === "product") return s.productImage ? { ...s, productOrig: image, productImage: image, saved: false } : null;
  // the editor may have cropped or resized it: its old drag / zoom would not fit -> back to centred "cover"
  if (slot === "bg") {
    if (!s.bgImage) return null;
    const pin = isDesign(s) && !s.editingSize ? { sizeOverrides: pinInherited(s) } : {};
    return { ...s, ...pin, ...backgroundFields(image, s.bgImageHasProduct, null, true), saved: false };
  }
  return null;
}
