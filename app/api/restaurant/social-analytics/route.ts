import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
    if (!profile?.tenant_id) return NextResponse.json({ instagram: null, facebook: null })

    const { data: tenant } = await supabaseAdmin
      .from("tenants")
      .select("instagram_user_id, instagram_access_token, facebook_page_id, facebook_access_token")
      .eq("id", profile.tenant_id)
      .single()

    const result: Record<string, any> = { instagram: null, facebook: null }

    // Instagram analytics
    if (tenant?.instagram_user_id && tenant?.instagram_access_token) {
      try {
        const igId = tenant.instagram_user_id
        const igToken = tenant.instagram_access_token

        // Account info + follower count
        const accountRes = await fetch(
          `https://graph.facebook.com/v19.0/${igId}?fields=followers_count,media_count,profile_picture_url,username,biography&access_token=${igToken}`
        )
        const account = await accountRes.json()

        // Recent 12 posts with engagement
        const mediaRes = await fetch(
          `https://graph.facebook.com/v19.0/${igId}/media?fields=id,caption,media_type,timestamp,like_count,comments_count,thumbnail_url,media_url&limit=12&access_token=${igToken}`
        )
        const media = await mediaRes.json()

        // Account-level insights (reach, impressions last 30 days)
        const insightRes = await fetch(
          `https://graph.facebook.com/v19.0/${igId}/insights?metric=reach,impressions,follower_count&period=day&since=${Math.floor(Date.now()/1000) - 30*86400}&until=${Math.floor(Date.now()/1000)}&access_token=${igToken}`
        )
        const insights = await insightRes.json()

        const posts = (media.data ?? []).map((p: any) => ({
          id: p.id,
          caption: (p.caption ?? "").slice(0, 100),
          type: p.media_type,
          timestamp: p.timestamp,
          likes: p.like_count ?? 0,
          comments: p.comments_count ?? 0,
          thumbnail: p.thumbnail_url || p.media_url || null,
        }))

        const totalLikes = posts.reduce((s: number, p: any) => s + p.likes, 0)
        const totalComments = posts.reduce((s: number, p: any) => s + p.comments, 0)
        const avgEngagement = posts.length > 0 ? Math.round((totalLikes + totalComments) / posts.length) : 0

        // Sum reach from insights
        let reach30d = 0
        let impressions30d = 0
        ;(insights.data ?? []).forEach((metric: any) => {
          const total = (metric.values ?? []).reduce((s: number, v: any) => s + (v.value ?? 0), 0)
          if (metric.name === "reach") reach30d = total
          if (metric.name === "impressions") impressions30d = total
        })

        result.instagram = {
          username: account.username,
          followers: account.followers_count ?? 0,
          mediaCount: account.media_count ?? 0,
          reach30d,
          impressions30d,
          avgEngagement,
          posts,
        }
      } catch {}
    }

    // Facebook analytics
    if (tenant?.facebook_page_id && tenant?.facebook_access_token) {
      try {
        const fbId = tenant.facebook_page_id
        const fbToken = tenant.facebook_access_token

        // Page info
        const pageRes = await fetch(
          `https://graph.facebook.com/v19.0/${fbId}?fields=name,fan_count,followers_count,picture&access_token=${fbToken}`
        )
        const page = await pageRes.json()

        // Page insights (30 days)
        const since = Math.floor(Date.now()/1000) - 30*86400
        const until = Math.floor(Date.now()/1000)
        const insightRes = await fetch(
          `https://graph.facebook.com/v19.0/${fbId}/insights?metric=page_impressions,page_reach,page_engaged_users,page_fan_adds&period=day&since=${since}&until=${until}&access_token=${fbToken}`
        )
        const insights = await insightRes.json()

        const metrics: Record<string, number> = {}
        ;(insights.data ?? []).forEach((m: any) => {
          metrics[m.name] = (m.values ?? []).reduce((s: number, v: any) => s + (v.value ?? 0), 0)
        })

        // Recent posts
        const postsRes = await fetch(
          `https://graph.facebook.com/v19.0/${fbId}/posts?fields=id,message,created_time,attachments{media}&limit=8&access_token=${fbToken}`
        )
        const postsData = await postsRes.json()

        result.facebook = {
          name: page.name,
          fans: page.fan_count ?? 0,
          followers: page.followers_count ?? 0,
          impressions30d: metrics.page_impressions ?? 0,
          reach30d: metrics.page_reach ?? 0,
          engaged30d: metrics.page_engaged_users ?? 0,
          newFans30d: metrics.page_fan_adds ?? 0,
          recentPosts: (postsData.data ?? []).slice(0, 8).map((p: any) => ({
            id: p.id,
            message: (p.message ?? "").slice(0, 100),
            created: p.created_time,
            thumbnail: p.attachments?.data?.[0]?.media?.image?.src ?? null,
          })),
        }
      } catch {}
    }

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
