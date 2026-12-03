export interface Groomer {
  name: string
  phone: string
  address: string
  hours: string
  bookingUrl?: string
  website?: string
  email?: string
  services: { name: string; description: string }[]
  extras: string[]
  greeting: string
}

export const groomers: Record<string, Groomer> = {
  "+14105751682": {
    name: "Woof Gang Bakery & Grooming Quarry Lake",
    phone: "+14105751682",
    address: "2542 Quarry Lake Drive, Baltimore, MD 21209",
    hours: "Monday–Saturday: 9am–7pm, Sunday: 10am–6pm",
    bookingUrl: "https://woofgangbakery.com/locations/quarry-lake-md",
    website: "https://woofgangbakery.com/locations/quarry-lake-md",
    email: "quarrylakemd@woofgangbakery.com",
    services: [
      {
        name: "Full Groom",
        description: "Full-style haircut, luxury bath with shampoo and conditioner, blow drying, full body brushing and styling, nail trimming and grinding, gentle ear cleansing, sanitary trim and anal gland expression. Finished with a stylish bandana and revitalizing spray.",
      },
      {
        name: "Mini Groom",
        description: "Luxury bath with shampoo and conditioner, blow drying, full body brushing and styling, nail trimming and grinding, gentle ear cleansing, sanitary trim, plus a trim of the face, paws, tail and ears. Finished with a stylish bandana and revitalizing spray.",
      },
      {
        name: "Luxury Bath",
        description: "Luxurious bath with shampoo and conditioner, blow drying, nail trimming and grinding, gentle ear cleansing, full body brushing and extra pampering. Finished with a stylish bandana and revitalizing spray.",
      },
    ],
    extras: ["Walk-In Nail Trim & Grind", "Teeth Brushing", "De-Matting", "Ear Cleansing", "Hypoallergenic Shampoo", "Flea & Tick Treatment"],
    greeting: "Thank you for calling Woof Gang Bakery and Grooming at Quarry Lake! How can I help you and your pup today?",
  },
}
