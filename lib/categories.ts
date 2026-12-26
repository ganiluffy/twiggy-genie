import photos from "@/data/dish-images.json";

// The eight cuisines in the dataset, each shown with a real dish photo (Wikimedia Commons, credited on /credits).
// Plain module (no "use client") so server pages can read it too.
const photo = (dish: string) => (photos as Record<string, { url: string }>)[dish]?.url ?? "";

export const CATEGORIES = [
  { cuisine: "Biryani", label: "Biryani", photo: photo("hyderabadi chicken biryani") },
  { cuisine: "South Indian", label: "South Indian", photo: photo("masala dosa") },
  { cuisine: "North Indian", label: "North Indian", photo: photo("paneer butter masala") },
  { cuisine: "Chinese", label: "Chinese", photo: photo("veg hakka noodles") },
  { cuisine: "Street Food", label: "Street food", photo: photo("pani puri") },
  { cuisine: "Healthy", label: "Healthy", photo: photo("quinoa salad") },
  { cuisine: "Desserts", label: "Desserts", photo: photo("gulab jamun") },
  { cuisine: "Seafood", label: "Seafood", photo: photo("prawn curry") },
] as const;

export const HERO_PHOTOS = { main: photo("veg thali"), a: photo("masala dosa"), b: photo("chilli paneer"), c: photo("gulab jamun") };
