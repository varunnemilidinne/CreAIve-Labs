/**
 * US Parcel Boundary Lookup
 *
 * All data sourced from free public county/state GIS portals.
 * US parcel data is legally required to be public record (state open-records laws).
 *
 * Architecture:
 *   1. FCC Area API  → identify county FIPS code from lat/lng (free, no key)
 *   2. County ArcGIS → exact surveyed lot polygon (free public records)
 *   3. OSM Overpass  → fallback for uncovered counties (free, global)
 */

export interface ParcelResult {
  boundary: [number, number][]  // % x/y relative to satellite image
  sqft: number
  source: "county-gis" | "osm" | "none"
  county?: string
  fips?: string
}

//  County ArcGIS endpoints 
// Indexed by 5-digit FIPS code (2-digit state + 3-digit county).
// All endpoints are free public ArcGIS REST MapServer or FeatureServer layer URLs.
// sqftField: attribute that contains lot area in sqft (optional — computed from polygon if absent)
// acreField: attribute that contains lot area in acres
// m2Field:   attribute that contains lot area in square meters

interface CountyEndpoint {
  url: string
  sqftField?: string
  acreField?: string
  m2Field?: string
}

const COUNTY_GIS: Record<string, CountyEndpoint> = {
  //  VIRGINIA 
  "51059": { // Fairfax County (Herndon, McLean, Reston, Vienna, Fairfax)
    url: "https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services/Parcels/FeatureServer/0",
    m2Field: "Shape__Area",
  },
  "51013": { // Arlington County
    url: "https://gis.arlingtonva.us/arcgis/rest/services/Parcel/MapServer/0",
  },
  "51153": { // Prince William County (Manassas, Woodbridge)
    url: "https://gis.pwcgov.org/arcgis/rest/services/Planning/Parcels/MapServer/0",
  },
  "51107": { // Loudoun County (Ashburn, Leesburg, Sterling)
    url: "https://gis.loudoun.gov/arcgis/rest/services/Parcel/Parcels/MapServer/0",
  },
  "51043": { // Clarke County
    url: "https://gis.clarkecounty.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  MARYLAND 
  "24031": { // Montgomery County (Bethesda, Rockville, Silver Spring, Gaithersburg)
    url: "https://gis.montgomerycountymd.gov/arcgis/rest/services/Parcels/MapServer/0",
    sqftField: "SQFEET",
  },
  "24033": { // Prince George's County (College Park, Bowie, Laurel)
    url: "https://gisportal.pgplanning.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "24027": { // Howard County (Columbia, Ellicott City)
    url: "https://gis.howardcountymd.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "24003": { // Anne Arundel County (Annapolis, Glen Burnie)
    url: "https://gis.aacounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "24510": { // Baltimore City
    url: "https://gis.baltimorecity.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "24005": { // Baltimore County
    url: "https://gis.baltimorecountymd.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  NORTH CAROLINA 
  "37183": { // Wake County (Raleigh, Cary, Apex, Morrisville)
    url: "https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0",
    acreField: "DEED_ACRES",
  },
  "37119": { // Mecklenburg County (Charlotte, Matthews, Mint Hill)
    url: "https://maps.mecklenburgcountync.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "37063": { // Durham County
    url: "https://maps.durhamnc.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "37135": { // Orange County (Chapel Hill, Carrboro)
    url: "https://gis.co.orange.nc.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "37067": { // Forsyth County (Winston-Salem)
    url: "https://gis.co.forsyth.nc.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "37081": { // Guilford County (Greensboro, High Point)
    url: "https://gis.guilfordcountync.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  GEORGIA 
  "13121": { // Fulton County (Atlanta, Sandy Springs, Alpharetta, Johns Creek)
    url: "https://gis.fultoncountyga.gov/arcgis/rest/services/Parcels/MapServer/0",
    acreField: "LAND_ACRES",
  },
  "13067": { // Cobb County (Marietta, Kennesaw, Smyrna)
    url: "https://maps.cobbcountyga.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "13135": { // Gwinnett County (Lawrenceville, Duluth, Suwanee)
    url: "https://gis.gwinnettcounty.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "13089": { // DeKalb County (Decatur, Tucker, Stone Mountain)
    url: "https://gis.dekalbcountyga.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "13117": { // Forsyth County GA (Cumming)
    url: "https://gis.forsythco.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "13057": { // Cherokee County GA (Canton)
    url: "https://gis.cherokeega.com/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  TEXAS 
  "48201": { // Harris County (Houston, Sugar Land, Pasadena)
    url: "https://gis.hctx.net/arcgis/rest/services/HCAD_Public/HCAD_Parcels/MapServer/0",
    sqftField: "LAND_SQFT",
  },
  "48113": { // Dallas County (Dallas, Irving, Garland)
    url: "https://gis.dallascounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48085": { // Collin County (Plano, Frisco, McKinney, Allen)
    url: "https://www.collincountytx.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48121": { // Denton County (Denton, Lewisville, Flower Mound, Carrollton)
    url: "https://gis.dentoncounty.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48439": { // Tarrant County (Fort Worth, Arlington, Mansfield, Keller)
    url: "https://gis.tarrantcounty.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48157": { // Fort Bend County (Sugar Land, Katy, Missouri City)
    url: "https://gis.fbctx.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48029": { // Bexar County (San Antonio)
    url: "https://gis.bexar.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48453": { // Travis County (Austin, Round Rock)
    url: "https://www.traviscad.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48209": { // Hays County (Kyle, Buda, San Marcos)
    url: "https://gis.hayscountytx.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "48491": { // Williamson County TX (Round Rock, Georgetown, Cedar Park)
    url: "https://gis.wilco.org/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  FLORIDA 
  "12086": { // Miami-Dade County
    url: "https://gis.miamidade.gov/arcgis/rest/services/Parcels/MapServer/0",
    sqftField: "LAND_SQFT",
  },
  "12011": { // Broward County (Fort Lauderdale, Hollywood, Miramar, Pembroke Pines)
    url: "https://gis.broward.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12099": { // Palm Beach County (West Palm Beach, Boca Raton, Boynton Beach)
    url: "https://www.co.palm-beach.fl.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12057": { // Hillsborough County (Tampa, Brandon, Temple Terrace)
    url: "https://gis.hillsboroughcounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12095": { // Orange County (Orlando, Kissimmee area)
    url: "https://gis.ocfl.net/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12103": { // Pinellas County (St. Petersburg, Clearwater, Largo)
    url: "https://egis.pinellas.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12117": { // Seminole County (Sanford, Oviedo, Casselberry)
    url: "https://gis.seminolecountyfl.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12071": { // Lee County (Fort Myers, Cape Coral)
    url: "https://gis.leegov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "12021": { // Collier County (Naples, Marco Island)
    url: "https://gis.colliercountyfl.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  ARIZONA 
  "04013": { // Maricopa County (Phoenix, Scottsdale, Tempe, Mesa, Chandler, Gilbert)
    url: "https://mcmap4.maricopa.gov/arcgis/rest/services/Property/Parcels/MapServer/0",
    sqftField: "AreaSF",
  },
  "04019": { // Pima County (Tucson, Marana, Sahuarita)
    url: "https://gis.pima.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "04021": { // Pinal County (Queen Creek, Casa Grande, Maricopa city)
    url: "https://gis.pinalcountyaz.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  COLORADO 
  "08031": { // Denver County
    url: "https://gis.denvergov.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "08059": { // Jefferson County (Lakewood, Arvada, Wheat Ridge, Golden)
    url: "https://gis.jeffco.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "08005": { // Arapahoe County (Aurora, Centennial, Englewood, Littleton)
    url: "https://gis.arapahoegov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "08035": { // Douglas County (Castle Rock, Parker, Highlands Ranch)
    url: "https://gis.douglas.co.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "08041": { // El Paso County (Colorado Springs)
    url: "https://gis.elpasoco.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "08123": { // Weld County (Greeley, Loveland area)
    url: "https://gis.weldgov.com/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  WASHINGTON 
  "53033": { // King County (Seattle, Bellevue, Redmond, Kirkland, Renton)
    url: "https://gisdata.kingcounty.gov/arcgis/rest/services/property/parcel/MapServer/0",
    sqftField: "SQ_FT_LOT",
  },
  "53061": { // Snohomish County (Everett, Bellevue area north, Bothell)
    url: "https://gis.snohomishcountywa.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "53053": { // Pierce County (Tacoma, Lakewood, Puyallup)
    url: "https://gis.co.pierce.wa.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "53011": { // Clark County WA (Vancouver)
    url: "https://gis.clark.wa.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  ILLINOIS 
  "17031": { // Cook County (Chicago, Naperville, Evanston, Skokie)
    url: "https://gisapps.cookcountyil.gov/arcgis/rest/services/ExternalApps/operationalLayers/MapServer/13",
    sqftField: "land_sq_ft",
  },
  "17043": { // DuPage County (Naperville, Wheaton, Aurora)
    url: "https://gis.dupageco.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "17197": { // Will County (Joliet, Bolingbrook)
    url: "https://gis.willcountyillinois.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "17089": { // Kane County (Aurora, Elgin, St. Charles)
    url: "https://gis.co.kane.il.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "17097": { // Lake County IL (Waukegan, Gurnee, Vernon Hills)
    url: "https://gis.lakecountyil.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  MINNESOTA 
  "27053": { // Hennepin County (Minneapolis, Bloomington, Plymouth, Eden Prairie)
    url: "https://gis.hennepin.us/arcgis/rest/services/Parcels/MapServer/0",
    sqftField: "AREA_SQ_FT",
  },
  "27123": { // Ramsey County (St. Paul, Roseville, Maplewood)
    url: "https://gis.ramseycounty.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "27037": { // Dakota County (Apple Valley, Burnsville, Lakeville, Eagan)
    url: "https://gis.co.dakota.mn.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "27163": { // Washington County MN (Woodbury, Stillwater, Cottage Grove)
    url: "https://gis.co.washington.mn.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "27019": { // Carver County MN (Chaska, Chanhassen)
    url: "https://gis.co.carver.mn.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "27139": { // Scott County MN (Shakopee, Prior Lake)
    url: "https://gis.co.scott.mn.us/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  NEW JERSEY 
  "34003": { // Bergen County (Hackensack, Paramus, Fort Lee)
    url: "https://gis.co.bergen.nj.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34013": { // Essex County (Newark, Montclair, Livingston)
    url: "https://gis.essexcountynj.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34039": { // Union County NJ (Elizabeth, Westfield, Summit)
    url: "https://gis.ucnj.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34023": { // Middlesex County NJ (New Brunswick, Edison, Woodbridge)
    url: "https://gis.middlesexcountynj.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34027": { // Morris County NJ (Morristown, Parsippany, Madison)
    url: "https://gis.co.morris.nj.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34029": { // Ocean County NJ (Toms River, Lakewood)
    url: "https://gis.co.ocean.nj.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "34025": { // Monmouth County NJ (Freehold, Middletown, Marlboro)
    url: "https://gis.visitmonmouth.com/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  NEW YORK 
  "36059": { // Nassau County (Great Neck, Hempstead, Uniondale)
    url: "https://gis.nassaucountyny.gov/arcgis/rest/services/Parcels/MapServer/0",
    sqftField: "LAND_SQ_FT",
  },
  "36103": { // Suffolk County (Babylon, Huntington, Brookhaven)
    url: "https://gis.suffolkcountyny.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "36119": { // Westchester County (White Plains, Yonkers, New Rochelle)
    url: "https://gis.westchestergov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "36071": { // Orange County NY (Newburgh, Middletown)
    url: "https://gis.orangecountygov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "36087": { // Rockland County NY (New City, Spring Valley)
    url: "https://gis.rocklandcountyny.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  PENNSYLVANIA 
  "42091": { // Montgomery County PA (Norristown, King of Prussia, Lansdale)
    url: "https://gis.montcopa.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "42017": { // Bucks County PA (Doylestown, Levittown, Newtown)
    url: "https://gis.buckscounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "42029": { // Chester County PA (West Chester, Exton, Downingtown)
    url: "https://gis.chesco.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "42045": { // Delaware County PA (Media, Upper Darby, Springfield)
    url: "https://gis.co.delaware.pa.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "42101": { // Philadelphia County PA
    url: "https://gis.phila.gov/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  OHIO 
  "39049": { // Franklin County (Columbus, Dublin, Westerville, Grove City)
    url: "https://gis.franklincountyohio.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "39035": { // Cuyahoga County (Cleveland, Parma, Lakewood, Strongsville)
    url: "https://gis.cuyahogacounty.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "39113": { // Montgomery County OH (Dayton, Kettering, Beavercreek)
    url: "https://gis.mcohio.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "39061": { // Hamilton County OH (Cincinnati, Blue Ash, Mason)
    url: "https://gis.hamilton-co.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "39093": { // Lorain County OH (Elyria, Lorain)
    url: "https://gis.loraincounty.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "39153": { // Summit County OH (Akron, Cuyahoga Falls, Stow)
    url: "https://gis.summitoh.net/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  MICHIGAN 
  "26125": { // Oakland County (Troy, Pontiac, Southfield, Novi, Rochester Hills)
    url: "https://gis.oakgov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "26099": { // Macomb County (Sterling Heights, Warren, Clinton Township)
    url: "https://gis.macombcountymi.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "26163": { // Wayne County (Detroit, Dearborn, Livonia, Canton)
    url: "https://gis.waynecounty.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "26065": { // Ingham County (Lansing, East Lansing, Okemos)
    url: "https://gis.ingham.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "26081": { // Kent County (Grand Rapids, Kentwood, Wyoming)
    url: "https://gis.accesskent.com/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  TENNESSEE 
  "47037": { // Davidson County (Nashville, Brentwood area)
    url: "https://gis.nashville.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "47157": { // Shelby County (Memphis, Germantown, Collierville)
    url: "https://gis.shelbycountytn.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "47187": { // Williamson County TN (Franklin, Brentwood)
    url: "https://gis.williamsoncounty-tn.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "47093": { // Knox County (Knoxville, Farragut)
    url: "https://gis.knoxcounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  CALIFORNIA 
  "06037": { // Los Angeles County
    url: "https://cache.gis.lacounty.gov/cache/rest/services/LACounty_Cache/LACounty_Parcel/MapServer/0",
    m2Field: "ShapeSTArea",
  },
  "06059": { // Orange County (Anaheim, Irvine, Santa Ana, Huntington Beach)
    url: "https://gis.ocgov.com/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06065": { // Riverside County (Riverside, Moreno Valley, Murrieta)
    url: "https://gis.countyofriverside.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06071": { // San Bernardino County (Ontario, Rancho Cucamonga, Fontana)
    url: "https://gis.sbcounty.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06073": { // San Diego County (San Diego, Chula Vista, El Cajon)
    url: "https://gis.sandiegocounty.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06085": { // Santa Clara County (San Jose, Sunnyvale, Santa Clara, Cupertino)
    url: "https://gis.sccgov.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06001": { // Alameda County (Oakland, Fremont, Berkeley, Hayward)
    url: "https://gis.acgov.org/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06013": { // Contra Costa County (Concord, Richmond, Walnut Creek)
    url: "https://gis.contracosta.ca.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06067": { // Sacramento County (Sacramento, Elk Grove, Roseville area)
    url: "https://gis.sacramentocounty.gov/arcgis/rest/services/Parcels/MapServer/0",
  },
  "06077": { // San Joaquin County (Stockton, Tracy, Manteca)
    url: "https://gis.sjcgov.org/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  OREGON 
  "41051": { // Multnomah County (Portland)
    url: "https://gis.multco.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "41067": { // Washington County OR (Beaverton, Hillsboro, Tigard)
    url: "https://gis.co.washington.or.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "41005": { // Clackamas County (Lake Oswego, West Linn, Oregon City)
    url: "https://gis.clackamas.us/arcgis/rest/services/Parcels/MapServer/0",
  },
  "41039": { // Lane County (Eugene, Springfield)
    url: "https://gis.lanecounty.org/arcgis/rest/services/Parcels/MapServer/0",
  },

  //  NEVADA 
  "32003": { // Clark County (Las Vegas, Henderson, North Las Vegas, Summerlin)
    url: "https://gisgate.clarkcountynv.gov/arcgis/rest/services/Parcels/MapServer/0",
    sqftField: "PARCEL_AMT",
  },
  "32031": { // Washoe County (Reno, Sparks)
    url: "https://gis.washoecounty.us/arcgis/rest/services/Parcels/MapServer/0",
  },
}

//  FCC FIPS lookup 

async function getFIPS(lat: number, lng: number): Promise<{ fips: string; county: string } | null> {
  try {
    const res = await fetch(
      `https://geo.fcc.gov/api/census/block/find?latitude=${lat}&longitude=${lng}&format=json`,
      { headers: { Accept: "application/json" } }
    )
    if (!res.ok) return null
    const data = await res.json()
    const stateFips  = data?.State?.FIPS
    const countyFips = data?.County?.FIPS
    const countyName = data?.County?.name
    if (!stateFips || !countyFips) return null
    // FCC returns state FIPS (2 chars) and county FIPS (3 chars); combine for 5-digit
    const fips = `${stateFips}${countyFips.slice(-3)}`
    return { fips, county: `${countyName}, ${data?.State?.code}` }
  } catch { return null }
}

//  Geo projection 

// Convert a GeoJSON ring ([lng, lat] pairs) to image % coordinates.
// The satellite image is 640×480 px centered at (centerLat, centerLng).
function geoRingToImagePct(
  ring: [number, number][],
  centerLat: number, centerLng: number,
  imgWidthFt: number, imgHeightFt: number
): [number, number][] {
  const metersPerDegLat = 111320
  const metersPerDegLng = 111320 * Math.cos(centerLat * Math.PI / 180)
  const imgWidthDeg  = (imgWidthFt  / 3.28084) / metersPerDegLng
  const imgHeightDeg = (imgHeightFt / 3.28084) / metersPerDegLat

  return ring
    .map(([lon, lat]): [number, number] => [
      ((lon - centerLng) / imgWidthDeg  + 0.5) * 100,
      ((centerLat - lat) / imgHeightDeg + 0.5) * 100,
    ])
    .filter(([x, y]) => x >= -10 && x <= 110 && y >= -10 && y <= 110)
}

//  Polygon area (Shoelace, ft²) 

function polyAreaSqft(polygon: [number, number][], widthFt: number, heightFt: number): number {
  const n = polygon.length
  if (n < 3) return 0
  let area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const xi = (polygon[i][0] / 100) * widthFt, yi = (polygon[i][1] / 100) * heightFt
    const xj = (polygon[j][0] / 100) * widthFt, yj = (polygon[j][1] / 100) * heightFt
    area += xi * yj - xj * yi
  }
  return Math.abs(area / 2)
}

//  County ArcGIS query 

async function queryCountyGIS(
  lat: number, lng: number,
  endpoint: CountyEndpoint,
  imgWidthFt: number, imgHeightFt: number
): Promise<{ boundary: [number, number][]; sqft: number } | null> {
  const params = new URLSearchParams({
    geometry:       `${lng},${lat}`,
    geometryType:   "esriGeometryPoint",
    inSR:           "4326",   // input coords are WGS84 lat/lng
    spatialRel:     "esriSpatialRelIntersects",
    returnGeometry: "true",
    outFields:      "*",
    outSR:          "4326",   // return coords as WGS84
    f:              "json",
  })

  const res = await fetch(`${endpoint.url}/query?${params}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return null

  const data = await res.json()
  const feature = data?.features?.[0]
  if (!feature) return null

  // ArcGIS can return Polygon or rings directly
  const rings: [number, number][][] =
    feature.geometry?.rings ??
    (feature.geometry?.type === "Polygon" ? [feature.geometry.coordinates[0]] : null)
  if (!rings?.[0]?.length) return null

  // Pick the largest ring (some parcels have holes or slivers)
  const mainRing = rings.reduce((a, b) => a.length >= b.length ? a : b)
  const boundary = geoRingToImagePct(mainRing as [number, number][], lat, lng, imgWidthFt, imgHeightFt)
  if (boundary.length < 3) return null

  // Determine sqft from attribute fields or compute from polygon
  const attrs = feature.attributes ?? {}
  let sqft = 0
  if (endpoint.sqftField && attrs[endpoint.sqftField] > 0) {
    sqft = Math.round(attrs[endpoint.sqftField])
  } else if (endpoint.acreField && attrs[endpoint.acreField] > 0) {
    sqft = Math.round(attrs[endpoint.acreField] * 43560)
  } else if (endpoint.m2Field && attrs[endpoint.m2Field] > 0) {
    sqft = Math.round(attrs[endpoint.m2Field] * 10.7639)
  } else {
    sqft = Math.round(polyAreaSqft(boundary, imgWidthFt, imgHeightFt))
  }

  return sqft >= 800 ? { boundary, sqft } : null
}

//  OSM Overpass fallback 

async function queryOSM(
  lat: number, lng: number,
  imgWidthFt: number, imgHeightFt: number
): Promise<{ boundary: [number, number][]; sqft: number } | null> {
  // Look for residential lot, grass area, or any enclosing landuse polygon
  const query = `[out:json][timeout:12];
(
  way["landuse"~"residential|grass|meadow|garden"](around:120,${lat},${lng});
  way["leisure"="garden"](around:120,${lat},${lng});
  relation["landuse"~"residential"](around:120,${lat},${lng});
);
out geom;`

  try {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: `data=${encodeURIComponent(query)}`,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const data = await res.json()

    // Find the smallest polygon that contains the point (most specific lot)
    let best: { boundary: [number, number][]; sqft: number } | null = null
    for (const el of data?.elements ?? []) {
      if (!el.geometry?.length) continue
      const ring: [number, number][] = el.geometry.map((n: any) => [n.lon, n.lat])
      const boundary = geoRingToImagePct(ring, lat, lng, imgWidthFt, imgHeightFt)
      if (boundary.length < 3) continue
      const sqft = Math.round(polyAreaSqft(boundary, imgWidthFt, imgHeightFt))
      if (sqft < 800 || sqft > 500000) continue
      if (!best || sqft < best.sqft) best = { boundary, sqft }
    }
    return best
  } catch { return null }
}

//  Public entry point 

export async function lookupParcel(
  lat: number, lng: number,
  imgWidthFt: number, imgHeightFt: number
): Promise<ParcelResult> {
  // 1. Identify county via FCC
  const fipsResult = await getFIPS(lat, lng)
  console.log(`[parcel] FIPS: ${fipsResult?.fips} county: ${fipsResult?.county}`)

  // 2. County ArcGIS
  if (fipsResult?.fips) {
    const endpoint = COUNTY_GIS[fipsResult.fips]
    if (endpoint) {
      try {
        const result = await queryCountyGIS(lat, lng, endpoint, imgWidthFt, imgHeightFt)
        if (result) {
          console.log(`[parcel] county-gis hit: ${result.sqft} sqft`)
          return { ...result, source: "county-gis", county: fipsResult.county, fips: fipsResult.fips }
        }
      } catch (e) { console.error("[parcel] county-gis error:", e) }
    } else {
      console.log(`[parcel] no endpoint for FIPS ${fipsResult.fips}`)
    }
  }

  // 3. OSM fallback
  try {
    const result = await queryOSM(lat, lng, imgWidthFt, imgHeightFt)
    if (result) {
      console.log(`[parcel] osm hit: ${result.sqft} sqft`)
      return { ...result, source: "osm", county: fipsResult?.county, fips: fipsResult?.fips }
    }
  } catch (e) { console.error("[parcel] osm error:", e) }

  console.log("[parcel] no parcel found, falling back to CV")
  return { boundary: [], sqft: 0, source: "none", county: fipsResult?.county, fips: fipsResult?.fips }
}
