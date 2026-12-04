// Como se llama cada cosa de OpenStreetMap en la ficha y en el buscador, en castellano y en ingles. Ver docs/visor.md.
import { EN, T } from "./idioma.js";

export const TYPE_ES = { yes: "Edificio", apartments: "Edificio de departamentos", residential: "Edificio residencial",
  house: "Casa", detached: "Casa", commercial: "Edificio comercial", retail: "Local comercial", office: "Oficinas",
  hotel: "Hotel", church: "Iglesia", cathedral: "Catedral", chapel: "Capilla", school: "Colegio",
  university: "Universidad", college: "Instituto", hospital: "Hospital", clinic: "Clínica", garage: "Cochera",
  garages: "Cocheras", parking: "Estacionamiento", industrial: "Industria", warehouse: "Almacén",
  construction: "En construcción", public: "Edificio público", government: "Gobierno", civic: "Edificio cívico",
  kiosk: "Quiosco", roof: "Techado", supermarket: "Supermercado", train_station: "Estación", service: "Servicio",
  huaca: "Sitio arqueológico", stadium: "Estadio", lighthouse: "Faro" };
export const USE_ES = { restaurant: "Restaurante", cafe: "Café", fast_food: "Comida rápida", bar: "Bar", pub: "Bar",
  bank: "Banco", atm: "Cajero", pharmacy: "Farmacia", hospital: "Hospital", clinic: "Clínica", doctors: "Consultorio",
  dentist: "Dentista", school: "Colegio", university: "Universidad", college: "Instituto", kindergarten: "Nido",
  library: "Biblioteca", cinema: "Cine", theatre: "Teatro", arts_centre: "Centro cultural",
  place_of_worship: "Templo", police: "Comisaría", fire_station: "Bomberos", townhall: "Municipalidad",
  post_office: "Correo", fuel: "Grifo", parking: "Estacionamiento", marketplace: "Mercado", ice_cream: "Heladería",
  nightclub: "Discoteca", casino: "Casino", bureau_de_change: "Casa de cambio", community_centre: "Centro comunal",
  hotel: "Hotel", hostel: "Hostal", guest_house: "Hospedaje", apartment: "Departamentos", museum: "Museo",
  gallery: "Galería", attraction: "Atractivo", supermarket: "Supermercado", mall: "Centro comercial",
  convenience: "Minimarket", clothes: "Ropa", shoes: "Zapatería", bakery: "Panadería", books: "Librería",
  computer: "Computación", electronics: "Electrónica", mobile_phone: "Celulares", optician: "Óptica",
  hairdresser: "Peluquería", beauty: "Belleza", jewelry: "Joyería", gift: "Regalos", department_store: "Tienda por departamentos",
  travel_agency: "Agencia de viajes", furniture: "Muebles", car: "Autos", variety_store: "Bazar", chemist: "Botica",
  company: "Empresa", government: "Gobierno", insurance: "Seguros", lawyer: "Abogados", estate_agent: "Inmobiliaria",
  coworking: "Coworking", ngo: "ONG", park: "Parque", playground: "Juegos para niños" };
const CUISINE_ES = { peruvian: "peruana", pizza: "pizza", chicken: "pollo", burger: "hamburguesas", italian: "italiana",
  japanese: "japonesa", chinese: "chifa", sushi: "sushi", coffee_shop: "café", seafood: "pescados y mariscos",
  ice_cream: "helados", mexican: "mexicana", sandwich: "sánguches", regional: "regional", international: "internacional" };
// en ingles: lo que no esta aqui cae al castellano (o al valor de OSM)
export const TYPE_EN = { yes: "Building", apartments: "Apartment building", residential: "Residential building",
  house: "House", detached: "House", commercial: "Commercial building", retail: "Shop", office: "Offices",
  hotel: "Hotel", church: "Church", cathedral: "Cathedral", chapel: "Chapel", school: "School",
  university: "University", college: "College", hospital: "Hospital", clinic: "Clinic", garage: "Garage",
  garages: "Garages", parking: "Parking", industrial: "Industrial", warehouse: "Warehouse",
  construction: "Under construction", public: "Public building", government: "Government", civic: "Civic building",
  kiosk: "Kiosk", roof: "Roof", supermarket: "Supermarket", train_station: "Station", service: "Service",
  huaca: "Archaeological site", stadium: "Stadium", lighthouse: "Lighthouse" };
export const USE_EN = { restaurant: "Restaurant", cafe: "Café", fast_food: "Fast food", bar: "Bar", pub: "Pub",
  bank: "Bank", atm: "ATM", pharmacy: "Pharmacy", hospital: "Hospital", clinic: "Clinic", doctors: "Doctor's office",
  dentist: "Dentist", school: "School", university: "University", college: "College", kindergarten: "Kindergarten",
  library: "Library", cinema: "Cinema", theatre: "Theatre", arts_centre: "Arts centre",
  place_of_worship: "Place of worship", police: "Police station", fire_station: "Fire station", townhall: "Town hall",
  post_office: "Post office", fuel: "Gas station", parking: "Parking", marketplace: "Market", ice_cream: "Ice cream",
  nightclub: "Nightclub", casino: "Casino", bureau_de_change: "Currency exchange", community_centre: "Community centre",
  hotel: "Hotel", hostel: "Hostel", guest_house: "Guest house", apartment: "Apartments", museum: "Museum",
  gallery: "Gallery", attraction: "Attraction", supermarket: "Supermarket", mall: "Shopping mall",
  convenience: "Convenience store", clothes: "Clothes", shoes: "Shoes", bakery: "Bakery", books: "Bookshop",
  computer: "Computers", electronics: "Electronics", mobile_phone: "Mobile phones", optician: "Optician",
  hairdresser: "Hairdresser", beauty: "Beauty", jewelry: "Jewelry", gift: "Gifts", department_store: "Department store",
  travel_agency: "Travel agency", furniture: "Furniture", car: "Cars", variety_store: "Variety store", chemist: "Drugstore",
  company: "Company", government: "Government", insurance: "Insurance", lawyer: "Lawyers", estate_agent: "Real estate",
  coworking: "Coworking", ngo: "NGO", park: "Park", playground: "Playground" };
const CUISINE_EN = { peruvian: "Peruvian", pizza: "pizza", chicken: "chicken", burger: "burgers", italian: "Italian",
  japanese: "Japanese", chinese: "Chinese-Peruvian (chifa)", sushi: "sushi", coffee_shop: "coffee", seafood: "seafood",
  ice_cream: "ice cream", mexican: "Mexican", sandwich: "sandwiches", regional: "regional", international: "international" };
export const TYPE = EN ? { ...TYPE_ES, ...TYPE_EN } : TYPE_ES, USE = EN ? { ...USE_ES, ...USE_EN } : USE_ES;
const CUISINE = EN ? { ...CUISINE_ES, ...CUISINE_EN } : CUISINE_ES;
const nice = s => s.replace(/_/g, " ");
export const useOf = t => {
  const out = [];
  for (const k of ["amenity", "shop", "tourism", "office", "leisure"]) {
    if (!t[k] || t[k] === "yes") continue;
    out.push(USE[t[k]] || (k === "shop" ? `${T("Tienda", "Shop")} (${nice(t[k])})` : nice(t[k])));
  }
  if (t.cuisine) out.push(T("cocina ", "cuisine: ") + t.cuisine.split(";").map(c => CUISINE[c] || nice(c)).join(", "));
  return out.join(" · ");
};
export const PARQUE = { playa: ["Playa", "Beach"], muelle: ["Muelle", "Pier"], parque: ["Parque", "Park"], verde: ["Área verde", "Green area"] };
export const claveParque = t => t.natural === "beach" ? "playa" : t.man_made === "pier" || t.man_made === "breakwater" ? "muelle"
  : t.leisure === "park" ? "parque" : "verde";
export const tipoParque = t => T(...PARQUE[claveParque(t)]);
