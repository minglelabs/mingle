"use client";

import { useEffect, useState } from "react";
import type { AppLocale } from "@/i18n/config";
import {
  peekLocalizedProfileLocation,
  reverseGeocodeProfileLocation,
  type ProfileLocationRecord,
} from "@/lib/profile-location";

/** A profile's place named in the reader's language; until that name is there, as it was stored. */
export function useLocalizedProfileLocation(
  location: ProfileLocationRecord | null,
  locale: AppLocale,
): ProfileLocationRecord | null {
  const [localized, setLocalized] = useState<ProfileLocationRecord | null>(() => (
    location ? { ...location, ...peekLocalizedProfileLocation(location, locale) } : null
  ));

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    void reverseGeocodeProfileLocation(location, locale).then((name) => {
      if (!cancelled) setLocalized({ ...location, ...name });
    });
    return () => {
      cancelled = true;
    };
  }, [locale, location]);

  return location
    && localized
    && localized.latitude === location.latitude
    && localized.longitude === location.longitude
    ? localized
    : location;
}
