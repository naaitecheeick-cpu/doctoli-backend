/**
 * ============================================================================
 * DÔCTÔLI - BACKEND CORE API (v2.5.0)
 * Plateforme de livraison médicale et logistique hospitalière pour la Guinée
 * ============================================================================
 */

const express = require('express');
const axios = require('axios');
require('dotenv').config();

const app = express();

// Middleware pour parser le JSON et gérer la sécurité de base
app.use(express.json());

// ============================================================================
// 1. BASE DE DONNÉES EN MÉMOIRE (MOCK DATA & FALLBACK)
// ============================================================================

// Établissements de santé partenaires (Hôpitaux, Cliniques, Laboratoires, Pharmacies)
let healthFacilities = [
  {
    id: "FAC-001",
    name: "Clinique Ambroise Paré",
    type: "CLINIQUE", // CLINIQUE, HOPITAL, LABORATOIRE, PHARMACIE
    city: "Conakry",
    district: "Dixinn",
    location: { lat: 9.5370, lng: -13.6785 },
    hasInternalPharmacy: true,
    hasColdChainStorage: true,
    contactPhone: "+224620000001"
  },
  {
    id: "FAC-002",
    name: "Hôpital National Donka",
    type: "HOPITAL",
    city: "Conakry",
    district: "Dixinn",
    location: { lat: 9.5480, lng: -13.6650 },
    hasInternalPharmacy: true,
    hasColdChainStorage: true,
    contactPhone: "+224620000002"
  },
  {
    id: "FAC-003",
    name: "Pharmacie Centrale de Guinée (PCG)",
    type: "PHARMACIE",
    city: "Conakry",
    district: "Kaloum",
    location: { lat: 9.5092, lng: -13.7122 },
    hasInternalPharmacy: true,
    hasColdChainStorage: true,
    contactPhone: "+224620000003"
  }
];

// Livreurs enregistrés
let couriers = [
  {
    id: "COU-101",
    name: "Mamadou Bah",
    phone: "+224621112233",
    vehicleType: "MOTO",
    hasColdContainer: true,
    isAvailable: true,
    currentLocation: { lat: 9.5350, lng: -13.6760 }
  }
];

// Commandes / Expeditions
let orders = [];

// Registre comptable et financier
let financialLedger = [];

// ============================================================================
// 2. LOGIQUE MÉTIER & CALCUL DE VENTILATION FINANCIÈRE
// ============================================================================

/**
 * Calcule la répartition des revenus selon la grille tarifaire Dôctôli :
 * - 1.0% sur la part du Ticket Modérateur (Co-pay)
 * - 1.0% sur la part de la Prise en charge Assurance
 * - 10.0% sur les Frais de Livraison
 */
function calculatePlatformFees(coPayAmount = 0, insuranceAmount = 0, deliveryFee = 0) {
  const coPayFee = coPayAmount * 0.01;
  const insuranceFee = insuranceAmount * 0.01;
  const deliveryCommission = deliveryFee * 0.10;

  const totalPlatformCommission = coPayFee + insuranceFee + deliveryCommission;
  const courierPayout = deliveryFee - deliveryCommission;
  const totalFacilityProductAmount = coPayAmount + insuranceAmount;

  return {
    breakdown: {
      coPayFee: Number(coPayFee.toFixed(2)),
      insuranceFee: Number(insuranceFee.toFixed(2)),
      deliveryCommission: Number(deliveryCommission.toFixed(2))
    },
    totalPlatformCommission: Number(totalPlatformCommission.toFixed(2)),
    courierPayout: Number(courierPayout.toFixed(2)),
    totalFacilityProductAmount: Number(totalFacilityProductAmount.toFixed(2))
  };
}

// ============================================================================
// 3. ROUTES API & ENDPOINTS
// ============================================================================

// --- 3.1. ROUTE DE SANTÉ / DIAGNOSTIC ---
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: "ONLINE",
    system: "Dôctôli Backend Core",
    version: "2.5.0",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// --- 3.2. ÉTABLISSEMENTS DE SANTÉ ---
// Lister tous les établissements ou filtrer par type
app.get('/api/facilities', (req, res) => {
  const { type, city } = req.query;
  let results = healthFacilities;

  if (type) {
    results = results.filter(f => f.type.toUpperCase() === type.toUpperCase());
  }
  if (city) {
    results = results.filter(f => f.city.toLowerCase() === city.toLowerCase());
  }

  res.json({
    count: results.length,
    facilities: results
  });
});

// Ajouter un nouvel établissement partenaires
app.post('/api/facilities', (req, res) => {
  const { name, type, city, district, location, hasInternalPharmacy, hasColdChainStorage, contactPhone } = req.body;

  if (!name || !type || !contactPhone) {
    return res.status(400).json({ error: "Les champs 'name', 'type' et 'contactPhone' sont obligatoires." });
  }

  const newFacility = {
    id: `FAC-00${healthFacilities.length + 1}`,
    name,
    type: type.toUpperCase(),
    city: city || "Conakry",
    district: district || "",
    location: location || { lat: 0, lng: 0 },
    hasInternalPharmacy: !!hasInternalPharmacy,
    hasColdChainStorage: !!hasColdChainStorage,
    contactPhone
  };

  healthFacilities.push(newFacility);
  res.status(201).json({ message: "Établissement ajouté avec succès", facility: newFacility });
});

// --- 3.3. LOGISTIQUE & COMMANDES DE LIVRAISON ---
// Créer une commande de livraison médicale
app.post('/api/orders', (req, res) => {
  try {
    const {
      patientId,
      facilityId,
      orderType, // 'PRESCRIPTION', 'HOSPITAL_TRANSFER', 'LAB_SAMPLE'
      items = [],
      coPayAmount = 0,
      insuranceAmount = 0,
      deliveryFee = 0,
      requiresColdChain = false,
      deliveryAddress
    } = req.body;

    if (!facilityId || !orderType || !deliveryAddress) {
      return res.status(400).json({
        error: "Les informations de l'établissement, le type de commande et l'adresse de livraison sont requis."
      });
    }

    // Calcul automatique de la ventilation financière
    const financialSplit = calculatePlatformFees(coPayAmount, insuranceAmount, deliveryFee);

    const newOrder = {
      orderId: `DOC-${Date.now()}`,
      patientId: patientId || "GUEST-PATIENT",
      facilityId,
      orderType,
      items,
      deliveryAddress,
      financials: {
        coPayAmount,
        insuranceAmount,
        deliveryFee,
        split: financialSplit
      },
      logistics: {
        requiresColdChain,
        status: 'PENDING_DISPATCH', // PENDING_DISPATCH, ASSIGNED, PICKED_UP, IN_TRANSIT, DELIVERED, CANCELLED
        assignedCourierId: null,
        currentTemperature: requiresColdChain ? "4°C" : null
      },
      createdAt: new Date().toISOString()
    };

    orders.push(newOrder);

    // Enregistrement dans le registre financier global
    financialLedger.push({
      transactionId: `TX-${Date.now()}`,
      orderId: newOrder.orderId,
      facilityId,
      platformRevenue: financialSplit.totalPlatformCommission,
      courierPayout: financialSplit.courierPayout,
      timestamp: new Date().toISOString()
    });

    res.status(201).json({
      message: "Commande médicale enregistrée et ventilation effectuée.",
      order: newOrder
    });

  } catch (error) {
    res.status(500).json({ error: "Erreur serveur lors de la création de la commande", details: error.message });
  }
});

// Obtenir la liste des commandes
app.get('/api/orders', (req, res) => {
  const { status, facilityId } = req.query;
  let filtered = orders;

  if (status) {
    filtered = filtered.filter(o => o.logistics.status === status.toUpperCase());
  }
  if (facilityId) {
    filtered = filtered.filter(o => o.facilityId === facilityId);
  }

  res.json({ count: filtered.length, orders: filtered });
});

// Mettre à jour le statut logistique d'une commande (ex: suivi par livreur / chaîne du froid)
app.patch('/api/orders/:id/status', (req, res) => {
  const { id } = req.params;
  const { status, courierId, currentTemp } = req.body;

  const order = orders.find(o => o.orderId === id);
  if (!order) {
    return res.status(404).json({ error: "Commande non trouvée." });
  }

  if (status) order.logistics.status = status.toUpperCase();
  if (courierId) order.logistics.assignedCourierId = courierId;
  if (currentTemp !== undefined) order.logistics.currentTemperature = `${currentTemp}°C`;

  res.json({
    message: "Statut de livraison mis à jour.",
    order
  });
});

// --- 3.4. COMPTABILITÉ & RAPPORTS COMPTABLES ---
// Consulter le rapport financier et la collecte des commissions Dôctôli
app.get('/api/finance/ledger', (req, res) => {
  const totalPlatformRevenue = financialLedger.reduce((sum, tx) => sum + tx.platformRevenue, 0);
  const totalCourierPayouts = financialLedger.reduce((sum, tx) => sum + tx.courierPayout, 0);

  res.json({
    summary: {
      totalTransactions: financialLedger.length,
      totalPlatformRevenue: Number(totalPlatformRevenue.toFixed(2)),
      totalCourierPayouts: Number(totalCourierPayouts.toFixed(2)),
      currency: "GNF / EUR"
    },
    transactions: financialLedger
  });
});

// ============================================================================
// 4. GESTION DES ERREURS & ROUTES NON TROUVÉES
// ============================================================================

app.use((req, res, next) => {
  res.status(404).json({
    error: "Ressource introuvable.",
    path: req.originalUrl
  });
});

app.use((err, req, res, next) => {
  console.error("Erreur serveur :", err.stack);
  res.status(500).json({
    error: "Une erreur interne s'est produite sur le serveur Dôctôli."
  });
});

// ============================================================================
// 5. DÉMARRAGE DU SERVEUR
// ============================================================================

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 DÔCTÔLI BACKEND EST EN LIGNE SUR LE PORT ${PORT}`);
  console.log(`🏥 Module hôpitaux, pharmacies & cliniques : ACTIF`);
  console.log(`💰 Moteur de ventilation financière : ACTIF`);
  console.log(`====================================================`);
});
