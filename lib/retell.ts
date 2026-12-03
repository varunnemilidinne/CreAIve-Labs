import Retell from "retell-sdk"

export const retell = new Retell({ apiKey: process.env.RETELL_API_KEY || "placeholder-key" })
