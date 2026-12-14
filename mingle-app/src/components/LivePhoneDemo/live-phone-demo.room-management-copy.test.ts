import { describe, expect, it } from "vitest";
import { resolveLivePhoneDemoRoomManagementCopy } from "@/components/LivePhoneDemo/live-phone-demo.room-management-copy";

const strings = (locale: string) =>
  Object.values(resolveLivePhoneDemoRoomManagementCopy(locale)).filter((value): value is string => typeof value === "string");

describe("room management copy is spelled with its accents (QA 12-12)", () => {
  it("es: the menu title and the rename texts", () => {
    const copy = resolveLivePhoneDemoRoomManagementCopy("es");
    expect(copy.menuItemLabel).toBe("Gestión de la conversación");
    expect(copy.pageTitle).toBe("Gestión de la conversación");
    expect(copy.renameDialogTitle).toBe("Cambiar nombre de la conversación");
    expect(copy.renameSuccessToastLabel).toBe("Se actualizó el nombre de la conversación.");
    expect(copy.renameErrorToastLabel).toBe("No se pudo actualizar el nombre de la conversación. Inténtalo de nuevo.");
    expect(copy.pictureInPictureButtonLabel).toBe("Abrir en modo Imagen dentro de imagen");
  });

  // Words that were typed without their marks; none may come back in any string.
  const unaccented: Record<string, RegExp> = {
    es: /conversacion\b|Intentalo|actualizo\b|\bmas tarde/,
    fr: /\ba ete\b|reessayer|mis a jour/,
    de: /Gesprach|andern|Mochten|loschen/,
    pt: /\bNao\b|possivel|voce\b/,
    it: /\be stat[oa]\b|\bpiu\b/,
    vi: /Khong|Vui long|cuoc tro chuyen|Quan ly|ngon ngu|\bDong\b|\bHuy\b|\bLuu\b|Quay lai/,
  };

  it.each(Object.keys(unaccented))("%s: no word left without its marks", (locale) => {
    for (const text of strings(locale)) expect(text, text).not.toMatch(unaccented[locale]);
  });

  it("vi: every sentence is written in Vietnamese letters, not plain ASCII", () => {
    const plain = strings("vi").filter((text) => /^[\x00-\x7F]*$/.test(text));
    // Only the two sort labels ("A-Z", "EN A-Z") have nothing to mark.
    expect(plain.every((text) => /A-Z$/.test(text)), plain.join(" | ")).toBe(true);
  });
});
