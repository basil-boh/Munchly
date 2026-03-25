/**
 * Presto-style field metadata for quick forms (PrestoJS targets web; this mirrors the idea in RN).
 * Use with shared validators / labels in screens.
 */
export const listingFields = {
  title: { label: 'Title', required: true, maxLength: 120 },
  description: { label: 'Description', required: false, maxLength: 2000 },
  price: { label: 'Price', required: true, min: 0 },
  image: { label: 'Photo', required: true },
} as const;

export const familyMemberFields = {
  display_name: { label: 'Name', required: true, maxLength: 80 },
} as const;

export const familyDishFields = {
  name: { label: 'Dish name', required: true, maxLength: 120 },
  notes: { label: 'Notes', required: false, maxLength: 2000 },
} as const;
