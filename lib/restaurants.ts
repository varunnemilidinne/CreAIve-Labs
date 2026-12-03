export interface Restaurant {
  name: string
  phone: string
  address: string
  hours: string
  cuisine: string
  menu: string
  specialties: string[]
  reservations: boolean
  reservationLink?: string
  website?: string
  greeting: string
  clover?: {
    merchantId: string
    apiToken: string
    sandbox: boolean
  }
}

export const restaurants: Record<string, Restaurant> = {
  "+14155238886": {
    name: "Demo Restaurant",
    phone: "+14155238886",
    address: "123 Main Street, Austin, TX 78701",
    hours: "Mon-Sun: 11am - 10pm",
    cuisine: "American",
    menu: `
      APPETIZERS: Wings $12, Nachos $10, Soup $8
      MAINS: Burger $16, Steak $28, Pasta $18, Salad $14
      DESSERTS: Cheesecake $8, Ice Cream $6
      DRINKS: Soda $3, Beer $6, Wine $9, Cocktails $12
    `,
    specialties: ["Signature Burgers", "Wood-fired Steaks", "Fresh Pasta"],
    reservations: true,
    reservationLink: "https://cal.com/demo-restaurant",
    website: "https://demorestaurant.com",
    greeting: "Hi! Thanks for texting Demo Restaurant. How can I help you today?",
  },
}
