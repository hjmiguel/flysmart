export function ageOnDate(birthDate, travelDate) {
  const [year, month, day] = birthDate.split("-").map(Number);
  const [travelYear, travelMonth, travelDay] = travelDate.split("-").map(Number);
  return travelYear - year - Number(travelMonth < month || (travelMonth === month && travelDay < day));
}

export function ageMatchesSearch(birthDate, travelDate, searchedAge) {
  if (birthDate > travelDate) return false;
  return searchedAge === null ? ageOnDate(birthDate, travelDate) >= 18 : ageOnDate(birthDate, travelDate) === searchedAge;
}

/**
 * @param {{ passenger_identity_documents_required?: boolean, supported_passenger_identity_document_types?: string[] | null, payment_requirements?: { requires_instant_payment: boolean } }} offer
 */
export function canHoldOffer(offer) {
  return offer.payment_requirements?.requires_instant_payment === false
    && (!offer.passenger_identity_documents_required || offer.supported_passenger_identity_document_types?.includes("passport") === true);
}

/**
 * @param {boolean} required
 * @param {{ number: string, issuingCountry: string, expiresOn: string } | undefined} passport
 * @param {string} travelDate
 */
export function passportForHold(required, passport, travelDate) {
  if (!required || !passport || passport.expiresOn < travelDate) return undefined;
  return {
    /** @type {const} */
    type: "passport",
    unique_identifier: passport.number,
    issuing_country_code: passport.issuingCountry,
    expires_on: passport.expiresOn,
  };
}
