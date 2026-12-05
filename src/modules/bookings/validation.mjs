export function ageOnDate(birthDate, travelDate) {
  const [year, month, day] = birthDate.split("-").map(Number);
  const [travelYear, travelMonth, travelDay] = travelDate.split("-").map(Number);
  return travelYear - year - Number(travelMonth < month || (travelMonth === month && travelDay < day));
}

export function ageMatchesSearch(birthDate, travelDate, searchedAge) {
  if (birthDate > travelDate) return false;
  return searchedAge === null ? ageOnDate(birthDate, travelDate) >= 18 : ageOnDate(birthDate, travelDate) === searchedAge;
}
