// The phone's way to this Mac on the same Wi-Fi: one question on a connection of its own, the parts of its answer, then
// the answer. Both ends hold one key, and a side without it does not get past the greeting (TLS with a pre-shared key).
// ios/build.sh makes the key once, in a file on the Mac, and puts a copy into the phone app beside the page's folder.
import Foundation
import Network

struct Link: Decodable {
    let host: String
    let port: UInt16
    let key: String

    static func read(_ file: URL?) -> Link? {
        guard let file, let d = try? Data(contentsOf: file), let link = try? JSONDecoder().decode(Link.self, from: d), Data(base64Encoded: link.key)?.count == 32 else { return nil }
        return link
    }

    var parameters: NWParameters {
        let tls = NWProtocolTLS.Options(), o = tls.securityProtocolOptions
        func bytes(_ d: Data) -> dispatch_data_t { d.withUnsafeBytes { DispatchData(bytes: $0) } as dispatch_data_t }
        sec_protocol_options_add_pre_shared_key(o, bytes(Data(base64Encoded: key)!), bytes(Data("open-chess".utf8)))
        sec_protocol_options_append_tls_ciphersuite(o, tls_ciphersuite_t(rawValue: UInt16(TLS_PSK_WITH_AES_256_GCM_SHA384))!)
        sec_protocol_options_set_min_tls_protocol_version(o, .TLSv12)
        sec_protocol_options_set_max_tls_protocol_version(o, .TLSv12)
        // the key is the only way in: no certificate is good enough
        sec_protocol_options_set_verify_block(o, { _, _, answer in answer(false) }, .global())
        return NWParameters(tls: tls)
    }
}

extension NWConnection {
    /// One message: its length in four bytes, then JSON.
    func say(_ m: [String: Any], then: (() -> Void)? = nil) {
        guard let d = try? JSONSerialization.data(withJSONObject: m) else { return cancel() }
        let size = withUnsafeBytes(of: UInt32(d.count).bigEndian) { Data($0) }
        send(content: size + d, completion: .contentProcessed { _ in then?() })
    }

    /// The next message, or nil when the other side is gone or sends something else.
    func hear(_ got: @escaping ([String: Any]?) -> Void) {
        take(4, Data()) { head in
            guard let head else { return got(nil) }
            let size = head.reduce(0) { $0 << 8 | Int($1) }
            guard size > 0, size < 64 << 20 else { return got(nil) }
            self.take(size, Data()) { d in got(d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }) }
        }
    }

    private func take(_ size: Int, _ had: Data, _ got: @escaping (Data?) -> Void) {
        receive(minimumIncompleteLength: 1, maximumLength: min(size - had.count, 1 << 18)) { d, _, _, _ in
            guard let d, !d.isEmpty else { return got(nil) }
            let all = had + d
            all.count == size ? got(all) : self.take(size, all, got)
        }
    }
}
