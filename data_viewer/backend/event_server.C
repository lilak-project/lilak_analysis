// data viewer's event server: one LILAK output file held open, one event read at a time.
// Run as `root -l -b -q 'event_server.C("<file>")'` (LILAK's libraries come with root's logon);
// it reads commands from stdin, one a line, and answers each with one line `@@ <json>`:
//   info            {entries, branches:[{name, cls}], pads, grid:{nx,x1,x2,nz,z1,z2,dx,dz,ntb}}
//   event N         {n, pads:[[id, z, x, max, tb, sum, nsim], …] (pads with a signal), counts:{branch: n}}
//   pad N ID        {n, id, z, x, raw:[512], shaped:[512] or [], sim:[[tb, charge, track], …]}
//   quit
// Everything else ROOT prints goes to the same stdout without the `@@ ` mark, and is skipped.

#include "TBranchElement.h"
#include "TClonesArray.h"
#include "TFile.h"
#include "TTree.h"
#include "TSystem.h"
#include <iostream>
#include <sstream>
#include <string>

// Global, not in a namespace: cling autoloads LILAK's classes (LKPad …) only at the top level.
TFile *dvFile = nullptr;
TTree *gTree = nullptr;
std::vector<std::pair<TString, TClonesArray *>> gArrays;   // every TClonesArray branch
TClonesArray *gPads = nullptr;                             // the first whose objects are LKPad
TString gPadBranch;
Long64_t gAt = -1;

void say(const std::string &json) { std::cout << "@@ " << json << std::endl; }
void fail(const std::string &what) { say("{\"error\":\"" + what + "\"}"); }

bool load(Long64_t n) {
    if (!gTree || n < 0 || n >= gTree->GetEntries()) return false;
    if (n != gAt) { gTree->GetEntry(n); gAt = n; }
    return true;
}

// The pad plane's grid: the detector's binning when the file keeps it, else AToMX's defaults
// (LKMicromegas: 64 x -128..128, 72 z 0..288, 4 mm pads).
std::string grid() {
    double x1 = -128, x2 = 128, z1 = 0, z2 = 288, dx = 4, dz = 4;
    int nx = 64, nz = 72;
    auto pc = (LKParameterContainer *) dvFile->Get("ParameterContainer");
    if (pc) {
        if (pc->CheckPar("atomx/padsize_x")) dx = pc->GetParDouble("atomx/padsize_x");
        if (pc->CheckPar("atomx/padsize_z")) dz = pc->GetParDouble("atomx/padsize_z");
        if (pc->CheckPar("atomx/binning_x")) { nx = pc->GetParInt("atomx/binning_x", 0); x1 = pc->GetParDouble("atomx/binning_x", 1); x2 = pc->GetParDouble("atomx/binning_x", 2); }
        if (pc->CheckPar("atomx/binning_z")) { nz = pc->GetParInt("atomx/binning_z", 0); z1 = pc->GetParDouble("atomx/binning_z", 1); z2 = pc->GetParDouble("atomx/binning_z", 2); }
    }
    return Form("{\"nx\":%d,\"x1\":%g,\"x2\":%g,\"nz\":%d,\"z1\":%g,\"z2\":%g,\"dx\":%g,\"dz\":%g,\"ntb\":512}", nx, x1, x2, nz, z1, z2, dx, dz);
}

void info() {
    std::ostringstream o;
    o << "{\"entries\":" << gTree->GetEntries() << ",\"pads\":\"" << gPadBranch << "\",\"branches\":[";
    for (size_t i = 0; i < gArrays.size(); ++i)
        o << (i ? "," : "") << "{\"name\":\"" << gArrays[i].first << "\",\"cls\":\"" << gArrays[i].second->GetClass()->GetName() << "\"}";
    o << "],\"grid\":" << grid() << "}";
    say(o.str());
}

void event(Long64_t n) {
    if (!load(n)) { fail("no such event"); return; }
    std::ostringstream o;
    o << "{\"n\":" << n << ",\"pads\":[";
    bool first = true;
    if (gPads) {
        for (int i = 0; i < gPads->GetEntriesFast(); ++i) {
            auto p = (LKPad *) gPads->At(i);
            int *a = p->GetArrayRawSig();
            int mx = 0, tb = -1;
            long sum = 0;
            for (int k = 0; k < 512; ++k) { sum += a[k]; if (a[k] > mx) { mx = a[k]; tb = k; } }
            if (mx <= 0) continue;
            o << (first ? "" : ",") << "[" << p->GetPadID() << "," << p->GetI() << "," << p->GetJ() << "," << mx << "," << tb << "," << sum << "," << p->GetNumSimHits() << "]";
            first = false;
        }
    }
    o << "],\"counts\":{";
    for (size_t i = 0; i < gArrays.size(); ++i)
        o << (i ? "," : "") << "\"" << gArrays[i].first << "\":" << gArrays[i].second->GetEntriesFast();
    o << "}}";
    say(o.str());
}

void pad(Long64_t n, int id) {
    if (!load(n) || !gPads) { fail("no such event"); return; }
    for (int i = 0; i < gPads->GetEntriesFast(); ++i) {
        auto p = (LKPad *) gPads->At(i);
        if (p->GetPadID() != id) continue;
        std::ostringstream o;
        o << "{\"n\":" << n << ",\"id\":" << id << ",\"z\":" << p->GetI() << ",\"x\":" << p->GetJ() << ",\"raw\":[";
        int *a = p->GetArrayRawSig(), *s = p->GetArrayShaped();
        for (int k = 0; k < 512; ++k) o << (k ? "," : "") << a[k];
        bool shaped = false;
        for (int k = 0; k < 512; ++k) if (s[k]) { shaped = true; break; }
        o << "],\"shaped\":[";
        if (shaped) for (int k = 0; k < 512; ++k) o << (k ? "," : "") << s[k];
        o << "],\"sim\":[";
        auto &tbs = p->GetSimHitTbArray();
        auto &qs = p->GetSimHitChargeArray();
        auto &ids = p->GetSimHitTrackIDArray();
        for (size_t k = 0; k < tbs.size(); ++k)
            o << (k ? "," : "") << "[" << tbs[k] << "," << (k < qs.size() ? qs[k] : 0) << "," << (k < ids.size() ? ids[k] : -1) << "]";
        o << "]}";
        say(o.str());
        return;
    }
    fail("no such pad in this event");
}

// The file comes in the environment (DV_FILE), never in the command line: a name is data, not C++.
void event_server() {
    const char *fileName = gSystem->Getenv("DV_FILE");
    dvFile = fileName ? TFile::Open(fileName) : nullptr;
    gTree = dvFile ? (TTree *) dvFile->Get("event") : nullptr;
    if (!gTree) { fail("no event tree in this file"); return; }
    for (auto b : *gTree->GetListOfBranches()) {
        auto be = dynamic_cast<TBranchElement *>(b);
        if (!be || TString(be->GetClassName()) != "TClonesArray") continue;
        auto arr = new TClonesArray(be->GetClonesName());
        gTree->SetBranchAddress(be->GetName(), &gArrays.emplace_back(be->GetName(), arr).second);
        if (!gPads && arr->GetClass()->InheritsFrom("LKPad")) { gPads = gArrays.back().second; gPadBranch = be->GetName(); }
    }
    // emplace_back may have moved earlier entries: address every branch again, now the vector stands.
    for (auto &a : gArrays) { gTree->SetBranchAddress(a.first, &a.second); if (a.first == gPadBranch) gPads = a.second; }
    say("{\"ready\":true}");
    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream in(line);
        std::string cmd;
        in >> cmd;
        if (cmd == "quit") break;
        else if (cmd == "info") info();
        else if (cmd == "event") { Long64_t n = -1; in >> n; event(n); }
        else if (cmd == "pad") { Long64_t n = -1; int id = -1; in >> n >> id; pad(n, id); }
        else if (!cmd.empty()) fail("unknown command");
    }
}
