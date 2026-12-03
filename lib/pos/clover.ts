// Clover POS Integration
// Docs: https://docs.clover.com/reference/api-reference-overview
// Sandbox: https://sandbox.dev.clover.com
// Production: https://api.clover.com

export interface CloverConfig {
  merchantId: string
  apiToken: string
  sandbox?: boolean
}

export interface CloverOrderItem {
  name: string
  price: number   // in cents
  quantity: number
  note?: string
}

export interface CloverOrder {
  items: CloverOrderItem[]
  note?: string
  customerName?: string
  customerPhone?: string
}

export async function createCloverOrder(config: CloverConfig, order: CloverOrder) {
  const baseUrl = config.sandbox
    ? "https://sandbox.dev.clover.com"
    : "https://api.clover.com"

  const headers = {
    Authorization: `Bearer ${config.apiToken}`,
    "Content-Type": "application/json",
  }

  // Step 1: Create the order
  const orderRes = await fetch(
    `${baseUrl}/v3/merchants/${config.merchantId}/orders`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        note: order.note ?? `Customer: ${order.customerName} | Phone: ${order.customerPhone}`,
        orderType: { id: "TAKE_OUT" },
      }),
    }
  )

  if (!orderRes.ok) {
    const err = await orderRes.text()
    throw new Error(`Clover order creation failed: ${err}`)
  }

  const cloverOrder = await orderRes.json()
  const orderId = cloverOrder.id

  // Step 2: Add line items
  for (const item of order.items) {
    await fetch(
      `${baseUrl}/v3/merchants/${config.merchantId}/orders/${orderId}/line_items`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: item.name,
          price: item.price,
          unitQty: item.quantity,
          note: item.note ?? "",
        }),
      }
    )
  }

  // Step 3: Fire the order to kitchen (prints receipt / makes sound on Clover device)
  await fetch(
    `${baseUrl}/v3/merchants/${config.merchantId}/orders/${orderId}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ state: "open" }),
    }
  )

  return { orderId, cloverOrder }
}

export async function getCloverMenuItems(config: CloverConfig) {
  const baseUrl = config.sandbox
    ? "https://sandbox.dev.clover.com"
    : "https://api.clover.com"

  const res = await fetch(
    `${baseUrl}/v3/merchants/${config.merchantId}/items?limit=100`,
    {
      headers: { Authorization: `Bearer ${config.apiToken}` },
    }
  )

  if (!res.ok) throw new Error("Failed to fetch Clover menu items")
  return res.json()
}
