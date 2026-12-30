/* ============================================================
   BELGIAN FOOD DATABASE & DEMO STATE
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  const BELGIAN_DB = [
    { id: 'db_egg', name: 'Eggs, whole (eieren)', cat: 'Dairy & Eggs', kcal: 155, p: 12.6, c: 1.1, f: 10.6 },
    { id: 'db_grapefruit', name: 'Yellow grapefruit (pompelmoes)', cat: 'Fruit', kcal: 40, p: 0.7, c: 9.0, f: 0.1 },
    { id: 'db_apple', name: 'Apple, Jonagold (appel)', cat: 'Fruit', kcal: 52, p: 0.3, c: 13.8, f: 0.2 },
    { id: 'db_banana', name: 'Banana (banaan)', cat: 'Fruit', kcal: 89, p: 1.1, c: 22.8, f: 0.3 },
    { id: 'db_orange', name: 'Orange (sinaasappel)', cat: 'Fruit', kcal: 47, p: 0.9, c: 11.8, f: 0.1 },
    { id: 'db_strawberries', name: 'Strawberries (aardbeien)', cat: 'Fruit', kcal: 32, p: 0.7, c: 7.7, f: 0.3 },
    { id: 'db_chicken', name: 'Chicken breast (kipfilet)', cat: 'Meat & Fish', kcal: 114, p: 23.0, c: 0, f: 2.0 },
    { id: 'db_beef_mince', name: 'Minced beef (rundsgehakt)', cat: 'Meat & Fish', kcal: 215, p: 19.0, c: 0, f: 15.0 },
    { id: 'db_salmon', name: 'Salmon fillet (zalmfilet)', cat: 'Meat & Fish', kcal: 208, p: 20.0, c: 0, f: 13.0 },
    { id: 'db_cod', name: 'Cod fillet (kabeljauw)', cat: 'Meat & Fish', kcal: 82, p: 18.0, c: 0, f: 0.7 },
    { id: 'db_ham', name: 'Cooked ham (gekookte ham)', cat: 'Meat & Fish', kcal: 110, p: 20.0, c: 1.0, f: 3.0 },
    { id: 'db_skyr', name: 'Skyr / Quark plain (magere plattekaas)', cat: 'Dairy & Eggs', kcal: 62, p: 11.0, c: 3.5, f: 0.2 },
    { id: 'db_greek_yog', name: 'Greek yogurt 0% (Griekse yoghurt)', cat: 'Dairy & Eggs', kcal: 57, p: 10.0, c: 3.8, f: 0.2 },
    { id: 'db_milk_semi', name: 'Semi-skimmed milk (halfvolle melk)', cat: 'Dairy & Eggs', kcal: 47, p: 3.4, c: 4.8, f: 1.5 },
    { id: 'db_gouda', name: 'Gouda cheese (jonge kaas)', cat: 'Dairy & Eggs', kcal: 356, p: 25.0, c: 0.1, f: 28.0 },
    { id: 'db_broccoli', name: 'Broccoli', cat: 'Vegetables', kcal: 34, p: 2.8, c: 6.6, f: 0.4 },
    { id: 'db_carrot', name: 'Carrots (wortelen)', cat: 'Vegetables', kcal: 41, p: 0.9, c: 9.6, f: 0.2 },
    { id: 'db_leek', name: 'Leek (prei)', cat: 'Vegetables', kcal: 61, p: 1.5, c: 14.2, f: 0.3 },
    { id: 'db_mushrooms', name: 'Mushrooms (champignons)', cat: 'Vegetables', kcal: 22, p: 3.1, c: 3.3, f: 0.3 },
    { id: 'db_onion', name: 'Onion (ui)', cat: 'Vegetables', kcal: 40, p: 1.1, c: 9.3, f: 0.1 },
    { id: 'db_tomato', name: 'Tomato (tomaat)', cat: 'Vegetables', kcal: 18, p: 0.9, c: 3.9, f: 0.2 },
    { id: 'db_chicory', name: 'Belgian endive (witloof)', cat: 'Vegetables', kcal: 17, p: 0.9, c: 3.4, f: 0.1 },
    { id: 'db_potato', name: 'Potatoes, boiled (aardappelen)', cat: 'Grains & Bread', kcal: 87, p: 1.9, c: 20.1, f: 0.1 },
    { id: 'db_rice_dry', name: 'White rice, dry (rijst)', cat: 'Grains & Bread', kcal: 360, p: 7.0, c: 79.0, f: 0.7 },
    { id: 'db_penne_dry', name: 'Penne pasta, dry', cat: 'Grains & Bread', kcal: 359, p: 12.5, c: 71.0, f: 1.5 },
    { id: 'db_oats', name: 'Oats (havermout)', cat: 'Grains & Bread', kcal: 379, p: 13.2, c: 67.7, f: 6.5 },
    { id: 'db_bread_whole', name: 'Wholemeal bread (volkoren brood)', cat: 'Grains & Bread', kcal: 247, p: 10.0, c: 42.0, f: 3.2 },
    { id: 'db_bread_white', name: 'White bread (wit brood)', cat: 'Grains & Bread', kcal: 265, p: 8.5, c: 50.0, f: 2.5 },
    { id: 'db_olive_oil', name: 'Olive oil (olijfolie)', cat: 'Pantry & Oils', kcal: 884, p: 0, c: 0, f: 100 },
    { id: 'db_butter', name: 'Butter (boter)', cat: 'Pantry & Oils', kcal: 717, p: 0.9, c: 0.1, f: 81 },
    { id: 'db_tomato_paste', name: 'Tomato paste (concentraat)', cat: 'Pantry & Oils', kcal: 82, p: 4.3, c: 15.0, f: 0.5 },
    { id: 'db_bouillon', name: 'Beef stock (bouillon, prepared)', cat: 'Pantry & Oils', kcal: 5, p: 0.5, c: 0.5, f: 0.1 },
    { id: 'db_coffee', name: 'Black coffee (unsweetened)', cat: 'Drinks', kcal: 2, p: 0.2, c: 0, f: 0 },
    { id: 'db_water', name: 'Water', cat: 'Drinks', kcal: 0, p: 0, c: 0, f: 0 },
    { id: 'db_whey_iso', name: 'Whey Protein Isolate powder', cat: 'Dairy & Eggs', kcal: 370, p: 86.0, c: 2.0, f: 1.5 }
  ];

  const CAT_I18N = {
    'Meat & Fish': 'db.catMeat',
    'Dairy & Eggs': 'db.catDairy',
    'Vegetables': 'db.catVeg',
    'Fruit': 'db.catFruit',
    'Grains & Bread': 'db.catGrains',
    'Pantry & Oils': 'db.catPantry',
    'Drinks': 'db.catDrinks'
  };

  function createEmptyState() {
    return {
      theme: 'light',
      lang: 'en',
      activeProfileId: null,
      profiles: [],
      customFoods: [],
      favorites: [],
      exercisePresets: [],
      batches: [],
      foodLogs: [],
      exerciseLogs: [],
      weightLogs: []
    };
  }

  Object.assign(NT, { BELGIAN_DB, CAT_I18N, createEmptyState });
})();
